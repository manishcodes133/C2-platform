import { useEffect, useState } from 'react';
import { getOfflineMaps, saveOfflineMaps, type OfflineMapConfig } from '../../api/offlineMaps';

export default function OfflineMapsConfiguration() {
  const [config, setConfig] = useState<OfflineMapConfig>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  const [tile, setTile] = useState({z: 0, x: 0, y: 0});
  const load = () => { setMessage(''); getOfflineMaps().then(r => setConfig(r.data)).catch(() => setMessage('Could not load offline map configuration.')); };
  useEffect(load, []);
  const update = (patch: Partial<OfflineMapConfig>) => { setConfig(c => c && ({...c, ...patch})); setPreview(''); setMessage(''); };
  return <section className="admin-panel">
    <h2 className="admin-panel-heading">Basemap connections</h2>
    <p className="admin-panel-description">Configure Esri imagery or your local tile service. Test coverage before enabling a provider for operators.</p>
    {config && <form onSubmit={async e => {
      e.preventDefault(); setBusy(true); setMessage('');
      try { const result = await saveOfflineMaps(config); setConfig(result.data); setMessage('Saved. Reopen or refresh the operator map to apply.'); }
      catch (error: any) { const detail = error.response?.data?.detail; setMessage(typeof detail === 'string' ? detail : 'Could not save. Check the URL and zoom range.'); }
      finally { setBusy(false); }
    }} style={{display: 'grid', gap: 20, maxWidth: 960}}>
      <fieldset><legend>Esri ArcGIS World Imagery</legend>
        <p>Online satellite imagery from Esri. Requires an ArcGIS API key with basemap privileges.</p>
        <label><input type="checkbox" checked={config.arcgis_enabled} onChange={e => update({arcgis_enabled: e.target.checked})}/> Enable Esri ArcGIS</label>
        <label style={{display: 'block'}}>Browser API key <input type="password" autoComplete="off" value={config.arcgis_api_key} required={config.arcgis_enabled} onChange={e => update({arcgis_api_key: e.target.value})}/></label>
        <small>This key is sent to authorized operator browsers. Restrict it to your C2 website origins. Never enter a client secret or administrator token.</small>
      </fieldset>
      <fieldset style={{display:'grid', gap:16}}><legend>Offline tile service</legend>
      <p className="admin-panel-description">Use a local server with a preloaded dataset. Map datasets are managed on that server.</p>
      <label><input type="checkbox" checked={config.enabled} onChange={e => update({enabled: e.target.checked})}/> Enable Offline Local Tiles</label>
      <label>Tile URL template<input style={{width: '100%'}} placeholder="https://maps.internal/tiles/{z}/{x}/{y}.png" value={config.url} onChange={e => update({url: e.target.value})} required={config.enabled}/></label>
      <small>Use HTTPS with a certificate trusted by operator browsers, or a /tiles/ path served by this installation. Do not include passwords or API keys.</small>
      <label>Attribution<input style={{width: '100%'}} maxLength={250} value={config.attribution} onChange={e => update({attribution: e.target.value})}/></label>
      <label>Minimum zoom <input type="number" min={0} max={22} value={config.min_zoom} onChange={e => update({min_zoom: Number(e.target.value)})}/></label>
      <label>Maximum zoom <input type="number" min={config.min_zoom} max={22} value={config.max_zoom} onChange={e => update({max_zoom: Number(e.target.value)})}/></label>
      <label><input type="checkbox" checked={config.tms} onChange={e => update({tms: e.target.checked})}/> TMS tile numbering (inverted Y); leave unchecked for XYZ</label>
      </fieldset>
      <fieldset><legend>Test a tile within your dataset coverage</legend>
        {(['z','x','y'] as const).map(key => <label key={key}>{key.toUpperCase()} <input aria-label={`Test tile ${key}`} type="number" min={0} value={tile[key]} onChange={e => {setPreview(''); setTile({...tile, [key]: Number(e.target.value)});}}/></label>)}
        <button type="button" onClick={() => {
          if (!/^(https:\/\/|\/tiles\/)/.test(config.url) || tile.z < 0 || tile.z > 22 || tile.x < 0 || tile.y < 0 || tile.x >= 2 ** tile.z || tile.y >= 2 ** tile.z) {setMessage('Enter a valid tile URL and coordinates.'); return;}
          setMessage('Loading preview…');
          setPreview(config.url.replace('{z}', String(tile.z)).replace('{x}', String(tile.x)).replace('{y}', String(config.tms ? 2 ** tile.z - 1 - tile.y : tile.y)));
        }}>Test tile</button>
        {preview && <img alt="Offline tile preview" src={preview} width={256} height={256} onLoad={() => setMessage('Tile loaded. Check the preview contains the expected map imagery.')} onError={() => setMessage('Tile could not load. Check server availability, certificate and dataset coverage.')}/>}
      </fieldset>
      <div className="admin-form-actions"><button disabled={busy} type="submit">{busy ? 'Saving…' : 'Save map settings'}</button> <button type="button" disabled={busy} onClick={load}>Reload saved settings</button></div>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}
