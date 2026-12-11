'use client';

import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';

import { cn } from '@/lib/utils';

const TooltipProvider = TooltipPrimitive.Provider;

const Tooltip = TooltipPrimitive.Root;

const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 6, collisionPadding = 12, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      // Never runs off the screen's edge
      collisionPadding={collisionPadding}
      className={cn(
        /*
         * A neutral surface, like the site's floating toolbars: the page's
         * background, a hairline ring and a soft shadow, in either theme.
         * Long text wraps at max-w-64 instead of stretching the line
         */
        'z-50 max-w-64 origin-(--radix-tooltip-content-transform-origin) overflow-hidden rounded-xl bg-background px-3 py-2 text-xs leading-4 text-pretty text-foreground shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_8px_24px_rgb(0_0_0/0.12)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_8px_24px_rgb(0_0_0/0.4)]',
        // Its motion is in globals.css: first one eases in, the next swaps instantly
        'tooltip',
        className,
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
