const ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send-form';

/**
 * Sends the form through EmailJS: the request its browser SDK 5.0.3 makes in `sendForm`, without the SDK.
 * Rejects when the keys are missing, the network fails or EmailJS answers with an error.
 *
 * @param {HTMLFormElement} form
 */
export async function sendContactForm(form) {
    const keys = {
        service_id: process.env.NEXT_PUBLIC_EMAILJS_SERVICE_ID,
        template_id: process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID,
        user_id: process.env.NEXT_PUBLIC_EMAILJS_PUBLIC_KEY,
    };
    const missing = Object.keys(keys).filter((name) => !keys[name]);
    if (missing.length) throw new Error(`EmailJS is not configured: ${missing.join(', ')}`);

    const body = new FormData(form);
    body.append('lib_version', '5.0.3');
    for (const [name, value] of Object.entries(keys)) body.append(name, value);

    const response = await fetch(ENDPOINT, { method: 'POST', body });
    if (!response.ok) throw new Error(`EmailJS answered ${response.status}: ${await response.text()}`);
}
