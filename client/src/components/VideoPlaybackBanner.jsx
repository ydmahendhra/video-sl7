import { X } from 'lucide-react';
import { AdsterraUnit } from './AdsterraSlot';

// A narrow, independent strip in the site's fullscreen stage, not over provider controls.
export default function VideoPlaybackBanner({ onDismiss }) {
  return <div className="dt-fullscreen-ad" data-playback-ad="fullscreen" aria-label="Fullscreen sponsored banner" onClick={e=>e.stopPropagation()}>
    <div className="dt-fullscreen-ad-unit">
      <AdsterraUnit unitKey="mobile320x50" placement="native-player" label="" immediate onUnavailable={onDismiss} />
    </div>
    <button type="button" aria-label="Close fullscreen advertisement" onClick={onDismiss}><X size={18}/></button>
  </div>;
}
