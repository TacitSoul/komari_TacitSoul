import { useId, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import './fleet-probe-help.css';

/** One disclosure for the fleet views, outside their individual cards and rows. */
export function FleetProbeHelp() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const descriptionId = useId();
  const label = t('chart.probeHelpLabel');

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="fleet-probe-help" {...(!open && { 'aria-controls': undefined })}>
        <CircleHelp size={15} aria-hidden />
        <span>{label}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="fleet-probe-help-panel"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-label={label}
          aria-describedby={descriptionId}
        >
          <p id={descriptionId}>
            {t('mcard.probeProtocolGuide', {
              defaultValue: 'ICMP reports packet loss. TCP and HTTP report failed checks, not packet loss. Percentages use only recorded probe attempts.',
            })}
          </p>
          <Popover.Close className="fleet-probe-help-close">{t('action.close')}</Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}