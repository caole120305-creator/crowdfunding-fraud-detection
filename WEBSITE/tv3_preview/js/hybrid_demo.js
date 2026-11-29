(() => {
  'use strict';
  const BASE = 'http://127.0.0.1:8000';
  const $ = (id) => document.getElementById(id);
  let latest = null, fetching = false, previousFingerprints = {};
  const short = (x) => x && x.length > 20 ? x.slice(0, 11) + '...' + x.slice(-7) : x;
  const info = (id, value) => { $(id).textContent = value; };
  const errText = (e) => e && e.message ? e.message : String(e);
  async function parseResponse(r) {
    let data;
    try { data = await r.json(); } catch { throw Error('API did not return JSON'); }
    if (!r.ok) throw Error(typeof data.detail === 'string' ? data.detail : ('HTTP ' + r.status));
    return data;
  }
  function updateButton() {
    $('commit').disabled = !latest || !latest.onchain_needs_update ||
      !latest.write_enabled || !$('ack').checked || latest.new_chain_donations < 1;
    if (!latest) return;
    if (!latest.write_enabled) info('commitMessage', 'API dang khoa quyen ghi; chi thu doc du lieu.');
    else if (!latest.onchain_needs_update) info('commitMessage', 'Diem tren contract da khop, hoac campaign khong cho cham lai. Khong gui tx.');
    else info('commitMessage', 'Chi ghi neu ban tick dong y va bam nut.');
  }
  function addTextRow(target, data) {
    const row = document.createElement('tr');
    for (const value of data) {
      const cell = document.createElement('td');
      const t = document.createElement('code');
      t.textContent = String(value);
      cell.appendChild(t);
      row.appendChild(cell);
    }
    target.appendChild(row);
  }
  function render(data) {
    latest = data;
    info('state', 'ON-CHAIN OK | ' + data.campaign_id);
    info('before', String(data.before.risk_score));
    info('after', String(data.after.risk_score));
    info('chainScore', data.chain.risk_score == null ? '-' : String(data.chain.risk_score));
    info('beforeInfo', data.before.risk_level + ' | ' + data.csv_transactions + ' giao dich');
    info('afterInfo', data.after.risk_level + ' | ' + data.hybrid_transactions + ' giao dich');
    info('chainInfo', data.chain.status + ' | ' + data.chain.escrow_eth + ' ETH test escrow');
    info('counts', 'Donated on-chain: ' + data.new_chain_donations + ' | Risk score goc ' + data.before.risk_score +
      ' -> hybrid ' + data.after.risk_score + ' | model: khong thay doi');
    const old = previousFingerprints[data.campaign_id];
    info('newEvents', data.new_chain_donations + ' transaction event(s) verified.' +
      (old && old !== data.fingerprint ? ' NEW chain donations detected since last check!' : ''));
    previousFingerprints[data.campaign_id] = data.fingerprint;
    const area = $('events');
    area.textContent = '';
    for (const d of data.donations.slice().reverse()) {
      addTextRow(area, [d.block_number, short(d.donor), d.amount_eth, d.timestamp_utc, d.tx_hash]);
    }
    if (!data.donations.length) addTextRow(area, ['-', 'No donations on this campaign', '-', '-', '-']);
    const ws = $('warnings');
    ws.textContent = '';
    for (const warning of data.warnings) {
      const li = document.createElement('li');
      li.textContent = warning;
      ws.appendChild(li);
    }
    updateButton();
  }
  async function refresh() {
    if (fetching) return;
    fetching = true;
    $('refresh').disabled = true;
    info('state', 'Dang doc Hardhat + AI...');
    const id = $('cid').value.trim().toUpperCase();
    try {
      if (!/^C[0-9]{3,}$/.test(id)) throw Error('Ma chien dich phai co dang C001');
      const r = await fetch(BASE + '/blockchain/hybrid-preview/' + encodeURIComponent(id), {cache: 'no-store'});
      render(await parseResponse(r));
    } catch (e) {
      latest = null;
      $('state').textContent = 'Loi ket noi: ' + errText(e);
      updateButton();
    } finally {
      fetching = false;
      $('refresh').disabled = false;
    }
  }
  async function commit() {
    if (!latest || $('commit').disabled) return;
    const score = latest.after.risk_score;
    const msg = 'Gui diem HYBRID ' + score + ' cho ' + latest.campaign_id +
      ' len Hardhat? Neu >80, contract co the FROZEN vinh vien. Tiep tuc?';
    if (!confirm(msg)) return;
    $('commit').disabled = true;
    info('commitMessage', 'Dang cho Oracle xac nhan...');
    try {
      const result = await parseResponse(await fetch(BASE + '/blockchain/hybrid-commit', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({campaign_id: latest.campaign_id,
          fingerprint: latest.fingerprint, expected_score: score,
          confirmed: true, acknowledge_limitations: true}),
      }));
      info('commitMessage', result.tx_hash ?
        'Oracle tx: ' + result.tx_hash + ' | On-chain: ' + result.onchain_status +
        ' (' + result.onchain_score + ')' : 'No new tx: ' + result.skip_reason);
      await refresh();
    } catch (e) { info('commitMessage', 'Oracle chua ghi: ' + errText(e)); }
    updateButton();
  }
  $('refresh').addEventListener('click', refresh);
  $('commit').addEventListener('click', commit);
  $('ack').addEventListener('change', updateButton);
  $('cid').addEventListener('change', () => { latest = null; updateButton(); refresh(); });
  setInterval(() => { if ($('auto').checked) refresh(); }, 12000);
  refresh();
})();
