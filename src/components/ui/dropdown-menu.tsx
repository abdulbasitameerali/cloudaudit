"use client";
import * as D from "@radix-ui/react-dropdown-menu";
import * as React from "react";
import { cn } from "./utils";

export const DropdownMenu = D.Root;
export const DropdownMenuTrigger = D.Trigger;
export const DropdownMenuContent = ({ className, sideOffset = 6, ...p }: React.ComponentProps<typeof D.Content>) => (
  <D.Portal>
    <D.Content sideOffset={sideOffset} className={cn("z-50 min-w-52 rounded-lg border bg-card p-1 text-foreground shadow-lg", className)} {...p} />
  </D.Portal>
);
export const DropdownMenuItem = ({ className, ...p }: React.ComponentProps<typeof D.Item>) => (
  <D.Item
    className={cn("flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-muted [&_svg]:size-4", className)}
    {...p}
  />
);
export const DropdownMenuLabel = ({ className, ...p }: React.ComponentProps<typeof D.Label>) => (
  <D.Label className={cn("px-2 py-1.5 text-xs text-muted-foreground", className)} {...p} />
);
export const DropdownMenuSeparator = () => <D.Separator className="-mx-1 my-1 h-px bg-border" />;
