// Static, script-free markup. The form posts back to its own URL without
// copying a recipient's token or address into the document.
export function unsubscribePage(confirmed: boolean) {
  const heading = confirmed ? "You’re unsubscribed" : "Stop these emails?";
  const message = confirmed
    ? "You won’t receive any more outreach or follow-ups from this Sendloom workspace."
    : "Unsubscribing stops future outreach and follow-ups from this Sendloom workspace.";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading} · Sendloom</title>
  <style>
    * { box-sizing: border-box }
    body {
      margin: 0; padding: 1.25rem; min-height: 100vh; min-height: 100svh;
      display: grid; place-items: center; color: #142132; background: #f3f8f6;
      font: 1rem/1.55 system-ui, sans-serif; text-align: center;
    }
    main {
      width: min(100%, 29rem); padding: clamp(1.25rem, 5vw, 2.5rem);
      background: white; border: 1px solid #dbe7e1; border-radius: 1.5rem;
      box-shadow: 0 14px 45px #173e2a0a;
    }
    .brand {
      display: flex; align-items: center; justify-content: center;
      font-size: 1.25rem; font-weight: 750; letter-spacing: -.045em;
    }
    .brand img { margin-right: .5rem; border-radius: 9px }
    .brand span { color: #127653 }
    .farewell {
      display: block; width: min(100%, 17rem, 42svh); height: auto;
      margin: 1rem auto; color: transparent;
    }
    h1 { font-size: clamp(1.5rem, 5vw, 2rem); line-height: 1.2; letter-spacing: -.04em; margin: 0 }
    p { margin: .75rem auto 0; max-width: 36ch; color: #526158; text-wrap: pretty }
    button {
      margin-top: 1.5rem; width: 100%; border: none; border-radius: .875rem;
      padding: .85rem 1rem; background: #107454; color: white;
      font: inherit; font-weight: 650; cursor: pointer;
    }
    button:hover { background: #095d42 }
    button:focus-visible { outline: 3px solid #127653; outline-offset: 4px }
    footer { margin-top: 1.5rem; font-size: .875rem; color: #526158 }
    @media (max-height: 32rem) { .farewell { width: 8rem; margin: .5rem auto } }
  </style>
</head>
<body>
  <main>
    <div class="brand"><img src="/icon-192.png" width="30" height="30" alt="">Send<span>loom</span></div>
    <img class="farewell" src="/img/sendloom-farewell.webp" width="720" height="480" alt="">
    <h1>${heading}</h1>
    <p>${message}</p>
    ${confirmed ? "" : '<form method="post"><button name="confirm" value="unsubscribe">Unsubscribe</button></form>'}
    <footer>Your inbox, your choice.</footer>
  </main>
</body>
</html>`;
}
