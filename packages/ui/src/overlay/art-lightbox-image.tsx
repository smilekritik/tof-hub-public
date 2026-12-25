import { useState } from 'react';
import type { LightboxImage } from '../primitives/types';

type Props = {
  image: LightboxImage;
  preview: NonNullable<LightboxImage['preview']>;
  originalSrc?: string;
  onOriginalError?: () => void;
  statusOverride?: string | null;
  loadingLabel: string;
  errorLabel: string;
  previewOnlyLabel: string;
};

export function ArtLightboxImage({ image, preview, originalSrc, onOriginalError, statusOverride, loadingLabel, errorLabel, previewOnlyLabel }: Props) {
  const [full, setFull] = useState<'pending' | 'ready' | 'failed'>('pending');
  const [small, setSmall] = useState<'pending' | 'ready' | 'failed'>('pending');
  const usePreview = Boolean(preview.src && preview.src !== image.src);
  const showingPreview = full !== 'ready' && usePreview && small === 'ready';
  const normalStatus = full === 'ready' ? null
    : full === 'failed' && showingPreview ? previewOnlyLabel
    : full === 'failed' && (!usePreview || small === 'failed') ? errorLabel
    : showingPreview ? null : loadingLabel;
  const status = statusOverride || normalStatus;
  const className = 'sim-lightbox__img sim-lightbox__img--static';

  function fullError() { if (originalSrc) onOriginalError?.(); else setFull('failed'); }

  return <>
    {full !== 'ready' && usePreview && small !== 'failed' && (
      <img
        className={`${className} sim-lightbox__art-preview`}
        src={preview.src}
        width={preview.width}
        height={preview.height}
        style={{ visibility: showingPreview ? 'visible' : 'hidden' }}
        alt={showingPreview ? image.alt : ''}
        loading="eager"
        decoding="async"
        fetchPriority="high"
        onLoad={() => setSmall('ready')}
        onError={() => setSmall('failed')}
      />
    )}
    <img
      key={originalSrc || image.src}
      className={className}
      src={originalSrc || image.src}
      width={preview.width}
      height={preview.height}
      style={{ visibility: showingPreview || full === 'failed' ? 'hidden' : 'visible' }}
      alt={image.alt}
      loading="eager"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={event => {
        const target = event.currentTarget;
        if (!target.decode) { setFull('ready'); return; }
        void target.decode().then(
          () => { if (target.isConnected) setFull('ready'); },
          () => { if (target.isConnected) fullError(); },
        );
      }}
      onError={fullError}
    />
    {status && <span className="sim-lightbox__image-status" role="status">{status}</span>}
  </>;
}
