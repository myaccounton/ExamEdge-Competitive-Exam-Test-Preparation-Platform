let pending;

// Do not load third-party payment code on exam, auth or guest pages.
export function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    const finish = () => {
      clearTimeout(timeout);
      script.onload = script.onerror = null;
      if (window.Razorpay) resolve();
      else {
        script.remove();
        reject(new Error("Checkout failed to load. Check your connection and retry."));
      }
    };
    const timeout = setTimeout(finish, 15000);
    script.onload = script.onerror = finish;
    document.head.appendChild(script);
  }).finally(() => { pending = null; });
  return pending;
}
