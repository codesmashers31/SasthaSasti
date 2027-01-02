/**
 * Prints raw HTML using a hidden off-screen iframe so browser popup blockers
 * never interrupt printing (even when triggered asynchronously after an API call).
 */
export function printHtml(html, { title = 'Print' } = {}) {
  return new Promise((resolve) => {
    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('title', title);
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';

      document.body.appendChild(iframe);

      const frameWin = iframe.contentWindow;
      const frameDoc = frameWin?.document || iframe.contentDocument;
      if (!frameWin || !frameDoc) {
        iframe.remove();
        resolve(false);
        return;
      }

      let printed = false;
      let cleaned = false;

      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 1000);
      };

      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        try {
          frameWin.focus();
          frameWin.addEventListener('afterprint', () => {
            cleanup();
            resolve(true);
          }, { once: true });
          frameWin.print();
          // Fallback cleanup in case afterprint never fires in some browsers
          setTimeout(() => {
            cleanup();
            resolve(true);
          }, 60000);
        } catch (err) {
          console.error('Iframe print error:', err);
          cleanup();
          resolve(false);
        }
      };

      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();

      // Ensure print runs once content is parsed/loaded (avoid double firing)
      if (frameDoc.readyState === 'complete') {
        setTimeout(triggerPrint, 80);
      } else {
        iframe.onload = () => setTimeout(triggerPrint, 80);
        setTimeout(triggerPrint, 500);
      }
    } catch (err) {
      console.error('printHtml failed:', err);
      resolve(false);
    }
  });
}
