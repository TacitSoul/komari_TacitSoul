import { useId, useLayoutEffect, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

/** An on-demand choice for a pointer hit shared by two or more map markers. */
export function GlobeRegionChooser({ codes, panelRef, onPick, onClose, onLeave }: {
  codes: readonly string[];
  panelRef: RefObject<HTMLDivElement | null>;
  onPick: (code: string) => void;
  onClose: () => void;
  onLeave: () => void;
}) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const names = typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(i18n.resolvedLanguage ?? 'en', { type: 'region' })
    : null;
  useLayoutEffect(() => {
    panelRef.current?.querySelector<HTMLButtonElement>('[data-region-choice]')?.focus({ preventScroll: true });
  }, [panelRef]);

  return (
    <div
      ref={panelRef}
      className="earth-tooltip globe-region-chooser is-open is-docked"
      role="group"
      aria-labelledby={titleId}
      onBlur={event => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) onLeave();
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="globe-region-chooser-head">
        <span id={titleId}>{t('earth.chooseRegion')}</span>
        <button type="button" className="globe-region-close" aria-label={t('action.close')} onClick={onClose}>
          <X size={15} aria-hidden />
        </button>
      </div>
      <ul className="globe-region-choices">
        {codes.map(code => (
          <li key={code}>
            <button type="button" className="globe-region-choice" data-region-choice={code} onClick={() => onPick(code)}>
              <img src={`/assets/flags/${code}.svg`} alt="" />
              <span>{names?.of(code) ?? code}</span>
              <span className="globe-region-code">{code}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}