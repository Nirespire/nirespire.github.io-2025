// How long success/error feedback stays on the button before it reverts.
// Mirrored by FEEDBACK_DURATION_MS in tests/llm-copy.spec.ts — keep in sync.
const LLM_COPY_FEEDBACK_MS = 2000;

function copyToClipboard(contentId, buttonElement) {
  // Prevent multiple clicks while feedback is active
  if (buttonElement.dataset.copying === 'true') {
    return;
  }

  const contentElement = document.getElementById(contentId);
  if (!contentElement) {
    console.error('Content element not found:', contentId);
    return;
  }

  const content = contentElement.innerText.trim();

  if (!content) {
    console.error('No content to copy');
    return;
  }

  // Use modern clipboard API with fallback
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard
      .writeText(content)
      .then(() => {
        showCopyFeedback(buttonElement, 'Copied!', true);
      })
      .catch((err) => {
        console.error('Failed to copy text: ', err);
        showCopyFeedback(buttonElement, 'Error!', false);
      });
  } else {
    // Fallback for older browsers or non-secure contexts
    const textArea = document.createElement('textarea');
    textArea.value = content;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();

    try {
      const successful = document.execCommand('copy');
      if (successful) {
        showCopyFeedback(buttonElement, 'Copied!', true);
      } else {
        showCopyFeedback(buttonElement, 'Error!', false);
      }
    } catch (err) {
      console.error('Failed to copy text: ', err);
      showCopyFeedback(buttonElement, 'Error!', false);
    } finally {
      document.body.removeChild(textArea);
    }
  }
}

function showCopyFeedback(buttonElement, message, success) {
  // Count copies that actually landed, not clicks — a failed copy is not
  // engagement. Optional call: analytics.js may be absent or blocked.
  if (success) {
    window.trackEvent?.('copy-for-llm');
  }

  // Set copying state to prevent multiple concurrent operations
  buttonElement.dataset.copying = 'true';

  // Store original values only if not already stored
  if (!buttonElement.dataset.originalText) {
    buttonElement.dataset.originalText = buttonElement.innerText;
    buttonElement.dataset.originalClasses = buttonElement.className;
  }

  buttonElement.innerText = message;

  // Announce the result to assistive tech. A silent innerText swap on the
  // button is not reliably announced, so mirror it into a polite live region.
  announceCopyResult(message);

  // Remove original classes and add feedback classes
  buttonElement.className = success
    ? 'flex items-center gap-1 py-1 px-2 rounded text-xs transition-colors duration-300 border llm-copy-success'
    : 'flex items-center gap-1 py-1 px-2 rounded text-xs transition-colors duration-300 border llm-copy-error';

  // Clear any existing timeout
  if (buttonElement.dataset.timeoutId) {
    clearTimeout(parseInt(buttonElement.dataset.timeoutId, 10));
  }

  // Set new timeout and store the ID
  const timeoutId = setTimeout(() => {
    buttonElement.innerText = buttonElement.dataset.originalText;
    buttonElement.className = buttonElement.dataset.originalClasses;

    // Clean up stored values and state
    delete buttonElement.dataset.copying;
    delete buttonElement.dataset.originalText;
    delete buttonElement.dataset.originalClasses;
    delete buttonElement.dataset.timeoutId;
  }, LLM_COPY_FEEDBACK_MS);

  buttonElement.dataset.timeoutId = timeoutId.toString();
}

// Announce copy success/failure to screen readers via a shared, visually
// hidden polite live region (created lazily, reused across clicks).
function announceCopyResult(message) {
  let region = document.getElementById('llm-copy-live-region');
  if (!region) {
    region = document.createElement('div');
    region.id = 'llm-copy-live-region';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    region.className = 'sr-only';
    document.body.appendChild(region);
  }
  // Reset then set so an identical consecutive message is still announced.
  region.textContent = '';
  region.textContent = message;
}

// Wire every copy button declaratively (`data-copy-target="<element id>"`):
// inline onclick handlers would need 'unsafe-inline' in the CSP's script-src.
// Loaded with `defer`, so the buttons are already in the DOM.
document.querySelectorAll('button[data-copy-target]').forEach((button) => {
  button.addEventListener('click', () => copyToClipboard(button.dataset.copyTarget, button));
});
