/* Shared wallet bar: no private keys; read RPC without connecting MetaMask. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  let timer;
  window.Toast = { show(message, kind) {
    let box = $('chainToast');
    if (!box) { box = document.createElement('div'); box.id = 'chainToast'; box.setAttribute('role','status'); document.body.appendChild(box); }
    box.className = 'chain-toast ' + (kind || ''); box.textContent = message; box.hidden = false;
    clearTimeout(timer); timer = setTimeout(() => { box.hidden = true; }, 6500);
  } };
  document.addEventListener('DOMContentLoaded', () => {
    const nav = document.querySelector('.u10');
    if (!nav) return;
    const btn = $('walletConnect') || nav.querySelector('button');
    if (!btn) return;
    const label = nav.querySelector('span');
    Chain.onState(s => {
      if (label) { label.textContent = s.phase === 'ready' ? '● Hardhat · Local' : '○ Chưa kết nối chuỗi'; label.title = s.message || 'Chain ID ' + s.chainId; }
      btn.textContent = s.account ? (s.wrongNetwork ? 'Đổi mạng MetaMask' : Chain.short(s.account)) : 'Kết nối MetaMask';
      btn.title = s.account || 'Kết nối ví thử nghiệm';
    });
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try { await Chain.connect(); Toast.show('Đã kết nối ví ' + Chain.short(Chain.state().account), 'ok'); }
      catch(e) { Toast.show(Chain.explain(e), 'err'); }
      finally { btn.disabled = false; }
    });
    Chain.init();
  });
})();
