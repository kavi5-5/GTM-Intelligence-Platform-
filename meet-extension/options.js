const DEFAULT_API = 'http://localhost:5000/api';

document.addEventListener('DOMContentLoaded', async () => {
  const cfg = await chrome.storage.sync.get({
    apiBase: DEFAULT_API,
    sellerEmail: '',
  });
  document.getElementById('apiBase').value = cfg.apiBase;
  document.getElementById('sellerEmail').value = cfg.sellerEmail;

  document.getElementById('save').onclick = async () => {
    await chrome.storage.sync.set({
      apiBase: document.getElementById('apiBase').value.trim() || DEFAULT_API,
      sellerEmail: document.getElementById('sellerEmail').value.trim(),
    });
    const msg = document.getElementById('msg');
    msg.hidden = false;
    setTimeout(() => { msg.hidden = true; }, 2000);
  };
});
