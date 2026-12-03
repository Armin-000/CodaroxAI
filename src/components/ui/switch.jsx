import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import "./switch.css";

// Controlled, accessible switch. Existing settings state remains in useApp().
export const Switch = React.forwardRef(function Switch({ className = "", ...props }, ref) {
  return (
    <SwitchPrimitive.Root
      ref={ref}
      className={`cdx-switch-root${className ? ` ${className}` : ""}`}
      {...props}
    >
      <SwitchPrimitive.Thumb className="cdx-switch-thumb" />
    </SwitchPrimitive.Root>
  );
});
