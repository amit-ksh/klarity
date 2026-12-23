let known: boolean | null = null;

/**
 * Whether 3D is drawn by a graphics card. Without one the processor does it, which is slow
 * enough to crash the tab, so callers show a picture instead.
 */
export function hasGraphicsCard(): boolean {
  if (known !== null) return known;
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return (known = false);
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return (known = !/swiftshader|llvmpipe|software|basic render/i.test(name));
}
