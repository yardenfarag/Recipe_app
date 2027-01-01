"use client";

import { useEffect } from "react";

/**
 * Tells the stylesheet how wide this browser's scrollbars are (`--scrollbar-room`, 0 where they lie over the page), so a
 * page stays where it is when a dialog hides its scrollbar (PIN-255, globals.css). Measured again on a resize, which is
 * also what zooming the page is.
 */
export function ScrollbarRoom() {
  useEffect(() => {
    const measure = () => {
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:100px;overflow:scroll";
      document.body.append(probe);
      document.documentElement.style.setProperty("--scrollbar-room", `${probe.offsetWidth - probe.clientWidth}px`);
      probe.remove();
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return null;
}
