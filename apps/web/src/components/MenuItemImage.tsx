import { Coffee } from "lucide-react";
import { cn } from "@/lib/utils";

export function MenuItemImage({
  imageUrl,
  alt,
  className,
  iconClassName,
}: {
  imageUrl: string | null;
  alt: string;
  className?: string;
  iconClassName?: string;
}) {
  if (imageUrl) {
    return (
      <img src={imageUrl} alt={alt} loading="lazy" className={cn("object-cover", className)} />
    );
  }
  return (
    <div
      className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}
      role="img"
      aria-label={alt}
    >
      <Coffee className={cn("h-8 w-8", iconClassName)} />
    </div>
  );
}
