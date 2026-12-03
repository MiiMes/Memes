export function createMemeBookmarklet(appUrl) {
  let parsedUrl;
  try {
    parsedUrl = new URL(appUrl);
  } catch {
    throw new Error("A valid MiiMes application URL is required.");
  }
  if (!["https:", "http:"].includes(parsedUrl.protocol) ||
    (parsedUrl.protocol === "http:" && !["localhost", "127.0.0.1"].includes(parsedUrl.hostname))) {
    throw new Error("The bookmarklet app URL must use HTTPS.");
  }
  parsedUrl.hash = "";
  const appBase = parsedUrl.href;
  const script = `(()=>{const app=${JSON.stringify(appBase)};const pick=e=>{const image=e.target.closest?.("img");if(!image||!/^https:\\/\\//.test(image.currentSrc||image.src))return;e.preventDefault();e.stopPropagation();document.removeEventListener("click",pick,true);const url=app+"#/editor?source="+encodeURIComponent(image.currentSrc||image.src)+"&title="+encodeURIComponent(document.title.slice(0,100));window.open(url,"_blank","noopener");};document.addEventListener("click",pick,true);alert("Click an HTTPS image to open it in MiiMes.");})()`;
  return `javascript:${script}`;
}
