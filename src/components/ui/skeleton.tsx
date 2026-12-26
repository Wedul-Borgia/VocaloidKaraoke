export function LoadingSkeleton({
  label = "正在加载本地词典…",
}: {
  label?: string;
}) {
  return (
    <div className="tw:grid tw:gap-4 tw:py-5" role="status" aria-busy="true">
      <small>{label}</small>
      <div className="skeletonBar tw:w-2/3" />
      <div className="skeletonBar" />
      <div className="skeletonBar tw:w-4/5" />
    </div>
  );
}
