import { getBuildDownloadCount, formatDownloadCount, type DownloadFormat } from "@/lib/downloads";
export default async function DownloadCount({
  className,
  format,
  suffix = "",
  variant,
}: {
  className?: string;
  format?: DownloadFormat;
  suffix?: string;
  variant?: string;
}) {
  const count = await getBuildDownloadCount();
  return count ? (
    <span className={className} title="Windows installer downloads">
      {formatDownloadCount(count, format)}
      {suffix}
    </span>
  ) : variant === "inline" ? (
    <a href="https://github.com/temidayoxyz/windocker/releases">GitHub Releases</a>
  ) : null;
}
