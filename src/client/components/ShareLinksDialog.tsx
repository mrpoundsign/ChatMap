import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useDialogLightDismiss } from '../utils/dialogHelpers.js';

export function buildShareUrls(
  slug: string,
  customDomain: string | null,
  useCustomDomain: boolean,
): { mapUrl: string; joinUrl: string; chatBlurb: string } {
  const origin = window.location.origin;
  const proto = window.location.protocol === 'http:' ? 'http:' : 'https:';
  const port = window.location.port ? `:${window.location.port}` : '';

  if (useCustomDomain && customDomain) {
    const base = `${proto}//${customDomain}${customDomain.endsWith('.localhost') ? port : ''}`;
    const mapUrl = `${base}/`;
    const joinUrl = `${base}/join`;
    return {
      mapUrl,
      joinUrl,
      chatBlurb: `Drop your pin on the viewer map! ${joinUrl}`,
    };
  }

  const mapUrl = `${origin}/m/${slug}`;
  const joinUrl = `${origin}/m/${slug}/join`;
  return {
    mapUrl,
    joinUrl,
    chatBlurb: `Drop your pin on the viewer map! ${joinUrl}`,
  };
}

interface ShareLinksDialogProps {
  open: boolean;
  slug: string;
  customDomain: string | null;
  mapTitle: string;
  onClose: () => void;
  onCopied: (message: string) => void;
}

export function ShareLinksDialog({
  open,
  slug,
  customDomain,
  mapTitle,
  onClose,
  onCopied,
}: ShareLinksDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [preferCustomDomain, setPreferCustomDomain] = useState(Boolean(customDomain));
  const [qrDataUrl, setQrDataUrl] = useState('');

  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    setPreferCustomDomain(Boolean(customDomain));
  }, [customDomain]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const urls = useMemo(
    () => buildShareUrls(slug, customDomain, preferCustomDomain),
    [slug, customDomain, preferCustomDomain],
  );

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(urls.joinUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, urls.joinUrl]);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onCopied(`Copied ${label}!`);
    } catch {
      onCopied(`Select and copy the ${label} manually.`);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="chatmap-dialog"
      aria-labelledby="share-links-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id="share-links-title">Share Viewer Links &amp; QR Code</h1>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onClose}
          aria-label="Close dialog"
        >
          Close
        </button>
      </div>

      <div className="dialog-body">
        <p className="hint" style={{ margin: 0 }}>
          Share the <strong>Direct Add-Pin Link</strong> in Twitch/YouTube/TikTok chat or your
          bio so viewers land straight inside the submission form for <strong>{mapTitle}</strong>.
        </p>

        {customDomain && (
          <label className="color-row">
            <span>Use custom domain ({customDomain})</span>
            <input
              type="checkbox"
              checked={preferCustomDomain}
              onChange={(e) => setPreferCustomDomain(e.target.checked)}
            />
          </label>
        )}

        <div className="field">
          <label htmlFor="share-join-url">Direct Add-Pin Link (best for !map / !pin)</label>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <input id="share-join-url" className="input" readOnly value={urls.joinUrl} />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => copyText(urls.joinUrl, 'direct /join link')}
            >
              Copy
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="share-map-url">Public Map Link (browse + Add Pin button)</label>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <input id="share-map-url" className="input" readOnly value={urls.mapUrl} />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => copyText(urls.mapUrl, 'public map link')}
            >
              Copy
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="share-chat-blurb">Chat Bot / Nightbot / StreamElements Blurb</label>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <input id="share-chat-blurb" className="input" readOnly value={urls.chatBlurb} />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => copyText(urls.chatBlurb, 'chat command text')}
            >
              Copy
            </button>
          </div>
        </div>

        {qrDataUrl && (
          <div
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.6rem',
              textAlign: 'center',
            }}
          >
            <img
              src={qrDataUrl}
              alt={`QR code to submit a pin to ${mapTitle}`}
              width={200}
              height={200}
              style={{
                borderRadius: '0.5rem',
                border: '1px solid var(--border-color)',
                background: '#ffffff',
              }}
            />
            <span className="hint">
              Phone viewers can scan this on stream to open <code>{urls.joinUrl}</code>
            </span>
            <a
              className="btn btn-sm"
              href={qrDataUrl}
              download={`${slug}-chatmap-qr.png`}
            >
              Download QR PNG
            </a>
          </div>
        )}
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}
