let currentModalDeal = null;
let cachedGroups = null;
let isBatchMode = false;
let batchSelectedProductIds = [];

function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.style.borderColor = isError ? 'var(--bad)' : 'var(--accent)';
  toast.style.display = 'block';
  setTimeout(() => {
    toast.style.display = 'none';
  }, 4000);
}

function formatBRL(val) {
  if (!val || isNaN(val)) return '';
  return 'R$ ' + parseFloat(val).toFixed(2).replace('.', ',');
}

function buildDefaultDealMessage(deal) {
  const lines = ['🔥 *ACHADO DO DIA!* 🔥', ''];
  lines.push(`📦 *${deal.title}*`);
  lines.push('');

  const numPrice = parseFloat(deal.price);
  const numOld = deal.oldPrice ? parseFloat(deal.oldPrice) : null;

  if (numOld && numOld > numPrice) {
    lines.push(`❌ De: ~${formatBRL(numOld)}~`);
    lines.push(`✅ *Por apenas: ${formatBRL(numPrice)}*`);
    if (deal.discountPct) {
      lines.push(`💥 *Desconto:* ${Math.round(deal.discountPct)}% OFF`);
    }
  } else {
    lines.push(`✅ *Preço: ${formatBRL(numPrice)}*`);
  }

  if (deal.coupon && deal.coupon.trim()) {
    lines.push(`🎟️ *Cupom:* \`${deal.coupon.trim()}\``);
  }

  if (deal.store && deal.store.trim()) {
    lines.push(`🏪 *Loja:* ${deal.store.trim()}`);
  }

  if (deal.score) {
    const scoreVal = Math.round(deal.score);
    const stars = scoreVal >= 70 ? '⭐⭐⭐⭐⭐' : scoreVal >= 50 ? '⭐⭐⭐⭐' : '⭐⭐⭐';
    lines.push(`📊 *Score Promoção Real:* ${scoreVal}/100 ${stars}`);
  }

  if (deal.url) {
    lines.push('');
    lines.push('🛒 *Garanta aqui:* 👇');
    lines.push(deal.url);
  }

  return lines.join('\n');
}

async function loadWhatsAppGroups() {
  const container = document.getElementById('modal-groups-list');
  if (!container) return;

  if (cachedGroups && cachedGroups.length) {
    renderGroupCheckboxes(cachedGroups);
    return;
  }

  try {
    const res = await fetch('/api/whatsapp/groups');
    if (!res.ok) throw new Error('Não foi possível buscar grupos');
    const groups = await res.json();
    cachedGroups = groups;
    renderGroupCheckboxes(groups);
  } catch (err) {
    container.innerHTML = '<div class="muted" style="color:#fca5a5;">⚠️ Nenhum grupo disponível ou WhatsApp desconectado. Você ainda pode usar o botão "Abrir no WhatsApp Web".</div>';
  }
}

function renderGroupCheckboxes(groups) {
  const container = document.getElementById('modal-groups-list');
  if (!container) return;

  if (!groups || !groups.length) {
    container.innerHTML = '<div class="muted">Nenhum grupo encontrado na conta conectada.</div>';
    return;
  }

  container.innerHTML = groups
    .map(
      (g) => `
    <label class="group-check-item">
      <input type="checkbox" name="modal_target_group" value="${g.id}" ${g.name === 'trials' || g.auto_send ? 'checked' : ''} />
      <span><b>${g.name}</b> <small class="muted">(${g.participantsCount || 0} membros)</small></span>
    </label>
  `
    )
    .join('');
}

// ---- Seleção Múltipla e Batch -----------------------------------------------

function updateBatchBar() {
  const checked = document.querySelectorAll('input.deal-select-check:checked');
  const count = checked.length;
  const bar = document.getElementById('batch-bar');
  const countEl = document.getElementById('selected-count');

  if (countEl) countEl.textContent = count;
  if (bar) {
    bar.style.display = count > 0 ? 'flex' : 'none';
  }
}

function toggleSelectAll(master) {
  const checks = document.querySelectorAll('input.deal-select-check');
  checks.forEach((c) => (c.checked = master.checked));
  updateBatchBar();
}

function clearAllSelections() {
  const checks = document.querySelectorAll('input.deal-select-check');
  checks.forEach((c) => (c.checked = false));
  const master = document.getElementById('check-all');
  if (master) master.checked = false;
  updateBatchBar();
}

function openBatchDispatchModal() {
  const checked = Array.from(document.querySelectorAll('input.deal-select-check:checked'));
  if (!checked.length) {
    showToast('Nenhuma oferta selecionada!', true);
    return;
  }

  isBatchMode = true;
  batchSelectedProductIds = checked.map((c) => parseInt(c.value, 10));

  const modal = document.getElementById('dispatch-modal');
  if (!modal) return;

  document.getElementById('modal-product-title').textContent = `🚀 Disparo em Massa: ${batchSelectedProductIds.length} Ofertas Selecionadas`;
  document.getElementById('modal-product-pricing').textContent = `As ${batchSelectedProductIds.length} ofertas serão enviadas em sequência para os grupos marcados, com intervalo de segurança anti-ban.`;

  const imgEl = document.getElementById('modal-product-img');
  imgEl.style.display = 'none';

  document.getElementById('modal-message-text').value = `[Modo Envio em Lote: ${batchSelectedProductIds.length} produtos]\nCada produto será formatado automaticamente com foto, preço, desconto, cupom e link.`;

  const feedback = document.getElementById('modal-status-feedback');
  feedback.style.display = 'none';
  feedback.textContent = '';
  feedback.className = 'feedback-box';

  modal.style.display = 'flex';
  loadWhatsAppGroups();
}

function sendTopNToWhatsApp(n = 5) {
  const checks = Array.from(document.querySelectorAll('input.deal-select-check'));
  clearAllSelections();
  checks.slice(0, n).forEach((c) => (c.checked = true));
  updateBatchBar();
  openBatchDispatchModal();
}

// ---- Modal Único ------------------------------------------------------------

function openDispatchModal(productId, title, price, oldPrice, discountPct, coupon, store, url, imageUrl, score) {
  isBatchMode = false;
  currentModalDeal = {
    productId,
    title,
    price,
    oldPrice,
    discountPct,
    coupon,
    store,
    url,
    imageUrl,
    score: score || null,
  };

  const modal = document.getElementById('dispatch-modal');
  if (!modal) return;

  document.getElementById('modal-product-title').textContent = title;
  const pricingText = oldPrice && parseFloat(oldPrice) > parseFloat(price)
    ? `${formatBRL(price)} (era ${formatBRL(oldPrice)} · -${Math.round(discountPct)}%) · ${store}`
    : `${formatBRL(price)} · ${store}`;
  document.getElementById('modal-product-pricing').textContent = pricingText;

  const imgEl = document.getElementById('modal-product-img');
  if (imageUrl) {
    imgEl.src = imageUrl;
    imgEl.style.display = 'block';
  } else {
    imgEl.style.display = 'none';
  }

  const defaultMsg = buildDefaultDealMessage(currentModalDeal);
  document.getElementById('modal-message-text').value = defaultMsg;

  const feedback = document.getElementById('modal-status-feedback');
  feedback.style.display = 'none';
  feedback.textContent = '';
  feedback.className = 'feedback-box';

  modal.style.display = 'flex';
  loadWhatsAppGroups();
}

function closeDispatchModal() {
  const modal = document.getElementById('dispatch-modal');
  if (modal) modal.style.display = 'none';
}

function resetDealMessage() {
  if (isBatchMode) return;
  if (!currentModalDeal) return;
  document.getElementById('modal-message-text').value = buildDefaultDealMessage(currentModalDeal);
}

function copyModalMessage() {
  const text = document.getElementById('modal-message-text').value;
  if (!text) return;
  navigator.clipboard.writeText(text).then(
    () => showToast('✅ Mensagem copiada com sucesso!'),
    () => showToast('❌ Falha ao copiar texto.', true)
  );
}

function openInWhatsAppWeb() {
  const text = document.getElementById('modal-message-text').value;
  if (!text) return;
  const waUrl = 'https://api.whatsapp.com/send?text=' + encodeURIComponent(text);
  window.open(waUrl, '_blank');
}

async function sendDealViaBot() {
  const checkboxes = document.querySelectorAll('input[name="modal_target_group"]:checked');
  const targetGroupIds = Array.from(checkboxes).map((cb) => cb.value);

  const feedback = document.getElementById('modal-status-feedback');
  const sendBtn = document.getElementById('btn-send-bot');

  if (!targetGroupIds.length) {
    feedback.textContent = 'Por favor, selecione ao menos um grupo de destino.';
    feedback.className = 'feedback-box error';
    feedback.style.display = 'block';
    return;
  }

  sendBtn.disabled = true;

  if (isBatchMode) {
    sendBtn.textContent = `Disparando ${batchSelectedProductIds.length} ofertas...`;
    feedback.textContent = `⏳ Enviando lote de ${batchSelectedProductIds.length} ofertas com pausa de 3 segundos entre elas para evitar bloqueio...`;
    feedback.className = 'feedback-box info';
    feedback.style.display = 'block';

    try {
      const res = await fetch('/api/whatsapp/batch-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_ids: batchSelectedProductIds,
          group_ids: targetGroupIds,
          delay_seconds: 3.0,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        feedback.textContent = `✅ Sucesso! ${data.count} ofertas foram enviadas para o WhatsApp!`;
        feedback.className = 'feedback-box success';
        showToast(`🚀 ${data.count} ofertas enviadas com sucesso!`);
        clearAllSelections();
        setTimeout(() => closeDispatchModal(), 2500);
      } else {
        feedback.textContent = `❌ Erro no envio em lote: ${data.detail || data.error || 'Falha no disparo'}`;
        feedback.className = 'feedback-box error';
      }
    } catch (err) {
      feedback.textContent = `❌ Erro de conexão com o servidor: ${err.message}`;
      feedback.className = 'feedback-box error';
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = '🚀 Disparar via Bot';
    }
    return;
  }

  // Envio Individual
  if (!currentModalDeal) return;
  const text = document.getElementById('modal-message-text').value;
  sendBtn.textContent = 'Disparando...';
  feedback.style.display = 'none';

  try {
    const res = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id: currentModalDeal.productId,
        group_ids: targetGroupIds,
        custom_text: text,
      }),
    });

    const data = await res.json();
    if (res.ok && data.success) {
      feedback.textContent = `✅ Oferta disparada com sucesso para ${targetGroupIds.length} grupo(s)!`;
      feedback.className = 'feedback-box success';
      feedback.style.display = 'block';
      showToast('🚀 Oferta disparada para o WhatsApp!');
      setTimeout(() => closeDispatchModal(), 2000);
    } else {
      const err = data.results?.find((r) => !r.success)?.error || data.error || 'Erro desconhecido ao disparar';
      feedback.textContent = `❌ Falha no disparo: ${err}`;
      feedback.className = 'feedback-box error';
      feedback.style.display = 'block';
    }
  } catch (err) {
    feedback.textContent = `❌ Erro de conexão com o servidor: ${err.message}`;
    feedback.className = 'feedback-box error';
    feedback.style.display = 'block';
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = '🚀 Disparar via Bot';
  }
}

// Fechar com ESC ou clique fora do modal
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDispatchModal();
});

document.addEventListener('click', (e) => {
  const modal = document.getElementById('dispatch-modal');
  if (e.target === modal) closeDispatchModal();
});
