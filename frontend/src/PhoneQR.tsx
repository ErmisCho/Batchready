import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

// "Join from your phone": the phone takes the call (camera + mic), this screen keeps the live board.
export default function PhoneQR({ url }: { url: string }) {
  const [open, setOpen] = useState(false);
  const [img, setImg] = useState('');
  useEffect(() => {
    if (open && !img) QRCode.toDataURL(url, { width: 260, margin: 1 }).then(setImg).catch(() => setImg(''));
  }, [open, img, url]);
  return (
    <>
      <button className="phone-qr-btn" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Join from phone'}</button>
      {open && (
        <div className="phone-qr">
          {img ? <img src={img} alt="QR code to join the call from your phone" /> : <div>Loading...</div>}
          <div>Scan with your phone camera, then tap <b>Start call</b> there.<br />This screen keeps showing your live board.</div>
        </div>
      )}
    </>
  );
}
