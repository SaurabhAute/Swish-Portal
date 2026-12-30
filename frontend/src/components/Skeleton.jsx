export default function Skeleton({ label = 'Loading posts', compact = false }) {
  return <div role="status" className={'paper-loader' + (compact ? ' compact' : '')}>
    <span className="visually-hidden">{label}</span>
    <div aria-hidden="true"><i /><i /><i /></div>
  </div>;
}
