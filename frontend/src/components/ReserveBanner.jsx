export default function ReserveBanner({ config }) {
  if (!config || config.bettingEnabled) return null;
  return <div className="reserve-banner"><span className="status-dot" />Betting is paused{config.disabledReason ? <small>{config.disabledReason}</small> : null}</div>;
}
