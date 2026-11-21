let currentModalDeal = null;
let cachedGroups = null;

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
    container.innerHTML = '<div class="muted">Nenhum grupo encontrado na conta conectada. Você pode enviar diretamente pelo WhatsApp Web usando o botão abaixo.</div>';
    return;
  }

  container.innerHTML = groups
    .map(
      (g) => `
    <label class="group-check-item">
      <input type="checkbox" name="modal_target_group" value="${g.id}" ${g.auto_send ? 'checked' : ''} />
      <span><b>${g.name}</b> <small class="muted">(${g.participantsCount || 0} membros)</small></span>
    </label>
  `
    )
    .join('');
}

function openDispatchModal(productId, title, price, oldPrice, discountPct, coupon, store, url, imageUrl, score) {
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
  if (!currentModalDeal) return;
  const text = document.getElementById('modal-message-text').value;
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
