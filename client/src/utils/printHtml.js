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

      // Wait for embedded images (like the SasthaSasti logo) before printing
      const waitForImagesAndPrint = () => {
        const imgs = Array.from(frameDoc.images || []);
        const pending = imgs.filter((img) => !img.complete);
        if (pending.length === 0) {
          setTimeout(triggerPrint, 80);
          return;
        }
        let remaining = pending.length;
        const done = () => {
          remaining -= 1;
          if (remaining <= 0) setTimeout(triggerPrint, 80);
        };
        pending.forEach((img) => {
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        });
        // Safety fallback so print never hangs if an image is slow
        setTimeout(triggerPrint, 2500);
      };

      if (frameDoc.readyState === 'complete') {
        waitForImagesAndPrint();
      } else {
        iframe.onload = waitForImagesAndPrint;
        setTimeout(waitForImagesAndPrint, 1000);
      }
    } catch (err) {
      console.error('printHtml failed:', err);
      resolve(false);
    }
  });
}
