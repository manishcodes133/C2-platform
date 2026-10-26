// import { useState } from 'react';
// import api from '../../../api/axios';
// import type { AssetRecord } from '../../../api/assets';

// export default function AssetAppearanceCells({asset}: {asset: AssetRecord}) {
//   const [icon, setIcon] = useState(asset.marker_icon ?? null);
//   const [color, setColor] = useState(asset.marker_color ?? null);
//   const [busy, setBusy] = useState(false);
//   const [message, setMessage] = useState('');
//   const save = async (nextIcon: string | null, nextColor: string | null) => {
//     setBusy(true); setMessage('');
//     try {
//       await api.put(`/assets/${asset.id}/appearance`, {icon:nextIcon, color:nextColor});
//       setIcon(nextIcon); setColor(nextColor); setMessage('Saved');
//     } catch { setMessage('Could not save. Please retry.'); }
//     finally { setBusy(false); }
//   };
//   const upload = async (file?: File) => {
//     if (!file) return;
//     if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
//       setMessage('Use PNG, JPEG or WebP, up to 2 MB.'); return;
//     }
//     setBusy(true); setMessage('');
//     try {
//       const bitmap = await createImageBitmap(file);
//       const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
//       const scale = Math.min(64 / bitmap.width, 64 / bitmap.height);
//       const w = bitmap.width * scale, h = bitmap.height * scale;
//       canvas.getContext('2d')!.drawImage(bitmap, (64-w)/2, (64-h)/2, w, h);
//       bitmap.close();
//       await save(canvas.toDataURL('image/png'), color);
//     } catch { setMessage('Image could not be read.'); }
//     finally { setBusy(false); }
//   };
//   return <>
//     <td onClick={e=>e.stopPropagation()} style={{minWidth:190}}>
//       <div style={{display:'flex',alignItems:'center',gap:8}}>
//         {icon ? <img src={icon} alt={`${asset.name} icon`} width={32} height={32} style={{objectFit:'contain',border:`2px solid ${color ?? 'var(--admin-border)'}`,borderRadius:6}}/> : <small>Type default</small>}
//         <label style={{cursor:busy?'wait':'pointer',border:'1px solid var(--admin-border)',padding:'6px 8px',borderRadius:5}}>
//           Upload
//           <input aria-label={`Upload icon for ${asset.name}`} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} style={{width:1,height:1,position:'absolute',opacity:0}} onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/>
//         </label>
//         {icon && <button type="button" aria-label={`Reset icon for ${asset.name}`} disabled={busy} onClick={()=>void save(null,color)}>Reset</button>}
//       </div>
//       <small role="status">{busy ? 'Saving…' : message}</small>
//     </td>
//     <td onClick={e=>e.stopPropagation()} style={{minWidth:145}}>
//       <div style={{display:'flex',alignItems:'center',gap:8}}>
//         <input type="color" aria-label={`Marker color for ${asset.name}`} value={color ?? '#00c8df'} disabled={busy} onChange={e=>void save(icon,e.target.value)} style={{width:36,height:32,padding:2,cursor:'pointer'}}/>
//         <small>{color ?? 'Default'}</small>
//       </div>
//       {color && <button type="button" aria-label={`Reset color for ${asset.name}`} disabled={busy} onClick={()=>void save(icon,null)}>Reset</button>}
//     </td>
//   </>;
// }
