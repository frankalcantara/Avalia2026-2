// Controle segmentado: espelha os rádios no <select> oculto que o app.js lê.
// Não contém lógica de jogo; só repassa o valor e dispara o evento "change".

for (const grupo of document.querySelectorAll('.segmentado[data-alvo]')) {
  const select = document.getElementById(grupo.dataset.alvo);
  if (!select) continue;
  const radios = grupo.querySelectorAll('input[type="radio"]');
  for (const r of radios) r.checked = r.value === select.value;
  grupo.addEventListener('change', (ev) => {
    const r = ev.target;
    if (!(r instanceof HTMLInputElement) || r.type !== 'radio' || select.value === r.value) return;
    select.value = r.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
