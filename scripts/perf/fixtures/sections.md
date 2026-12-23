<!--
Template sections for the synthetic posts in ../lib/dataset.mjs, taken from three published byjc.dev posts
(Coolify vs Vercel, Hydrogen and Liquid, React hooks) plus four short sh, sql and js sections.
The seed splits this file on the section marker lines; text above the first marker is ignored.
-->

<!-- section -->
### Quick example

```bash
npm install -g vercel
vercel
```

That's not just simple, it's *dangerously* simple.

And that's exactly why [Vercel](https://vercel.com/) is so popular. It removes friction and lets you focus on building.

If you want the platform details, the [Vercel Docs](https://vercel.com/docs) are worth reading.

<!-- section -->
### How Liquid works

Liquid uses a mix of **objects**, **tags**, and **filters** to render dynamic content inside HTML templates.

```liquid
<!-- Output an object value -->
<h1>{{ product.title }}</h1>

<!-- Loop through items -->
{% for item in cart.items %}
  <p>{{ item.title }} - {{ item.price | money }}</p>
{% endfor %}

<!-- Conditional logic -->
{% if product.available %}
  <button>Add to Cart</button>
{% else %}
  <p>Sold Out</p>
{% endif %}
```

Shopify renders Liquid on the server and sends plain HTML to the browser. No client-side framework involved.

<!-- section -->
### 1. Set up the Shopify CLI

Install the [Shopify CLI](https://shopify.dev/docs/themes/tools/cli):

```bash
npm install -g @shopify/cli @shopify/theme
```

<!-- section -->
### 2. Log in to your Shopify partner account

```bash
shopify auth login
```

This opens a browser and connects the CLI to your Shopify account.

<!-- section -->
### 3. Pull down an existing theme or start from Dawn

```bash
# Clone the official Dawn starter theme
shopify theme init my-client-theme

# Or pull from an existing store
shopify theme pull --store=your-client-store.myshopify.com
```

<!-- section -->
### 5. Customize templates and sections

Edit the Liquid files directly. Add sections for reusable page components, customize the product template, adjust the cart — whatever the client needs.

```liquid
<!-- sections/hero-banner.liquid -->
<section class="hero">
  <h2>{{ section.settings.heading }}</h2>
  <p>{{ section.settings.subheading }}</p>
  <a href="{{ section.settings.button_url }}">
    {{ section.settings.button_label }}
  </a>
</section>

{% schema %}
{
  "name": "Hero Banner",
  "settings": [
    { "type": "text", "id": "heading", "label": "Heading" },
    { "type": "text", "id": "subheading", "label": "Subheading" },
    { "type": "text", "id": "button_label", "label": "Button Label" },
    { "type": "url", "id": "button_url", "label": "Button URL" }
  ]
}
{% endschema %}
```

The `{% schema %}` block makes this section configurable inside the Shopify theme editor — no code needed for the client to change copy.

<!-- section -->
### 6. Push changes to the store

```bash
shopify theme push
```

<!-- section -->
### 2. Connect to the client's Shopify store

In your `.env` file:

```env
PUBLIC_STORE_DOMAIN=your-client-store.myshopify.com
PUBLIC_STOREFRONT_API_TOKEN=your_storefront_api_token
```

To get the Storefront API token:
1. Go to the Shopify admin
2. **Settings > Apps and sales channels > Develop apps**
3. Create a new app
4. Under **API credentials**, generate a Storefront API access token
5. Make sure to enable the scopes you need (products, cart, orders, etc.)

<!-- section -->
### 5. Handle the cart

Hydrogen has a built-in `CartForm` component and cart utilities that handle Shopify's cart API:

```jsx
import { CartForm } from '@shopify/hydrogen';

export function AddToCartButton({ variantId }) {
  return (
    <CartForm
      route="/cart"
      action={CartForm.ACTIONS.LinesAdd}
      inputs={{ lines: [{ merchandiseId: variantId, quantity: 1 }] }}
    >
      <button type="submit">Add to Cart</button>
    </CartForm>
  );
}
```

<!-- section -->
## useState

[`useState`](https://react.dev/reference/react/useState) is the most fundamental hook. It lets a component remember something between renders.

```jsx
import { useState } from 'react';

function Counter() {
  const [count, setCount] = useState(0);

  return (
    <div>
      <p>Count: {count}</p>
      <button onClick={() => setCount(count + 1)}>Increment</button>
    </div>
  );
}
```

`useState` returns two things: the current value and a function to update it. When you call the setter, React re-renders the component with the new value.

<!-- section -->
### What to watch out for

Missing dependencies in the array is the most common `useEffect` mistake. If your effect uses a value from the component, it should be in the array, otherwise you'll read stale data.

Also, don't use `useEffect` for derived values. If you can compute something directly from existing state or props, just compute it inline:

```jsx
// Don't do this
const [fullName, setFullName] = useState('');
useEffect(() => {
  setFullName(`${firstName} ${lastName}`);
}, [firstName, lastName]);

// Do this instead
const fullName = `${firstName} ${lastName}`;
```

<!-- section -->
## useMemo

[`useMemo`](https://react.dev/reference/react/useMemo) caches the result of a calculation and only recomputes it when its dependencies change.

```jsx
import { useState, useMemo } from 'react';

function ProductList({ products, filterTerm }) {
  const filtered = useMemo(() => {
    return products.filter(p =>
      p.name.toLowerCase().includes(filterTerm.toLowerCase())
    );
  }, [products, filterTerm]);

  return (
    <ul>
      {filtered.map(p => <li key={p.id}>{p.name}</li>)}
    </ul>
  );
}
```

Without `useMemo`, `filtered` would be recomputed on every render, even if `products` and `filterTerm` haven't changed. With it, the computation only runs when those values actually change.

<!-- section -->
### useMemo vs useCallback

[`useCallback`](https://react.dev/reference/react/useCallback) is the same idea but for functions instead of values:

```jsx
// useMemo — caches a value
const sortedList = useMemo(() => [...items].sort(), [items]);

// useCallback — caches a function
const handleClick = useCallback(() => {
  doSomething(id);
}, [id]);
```

Use `useCallback` when you're passing a function as a prop to a memoized child component and want to avoid unnecessary re-renders.

<!-- section -->
### Why developers like [Vercel](https://vercel.com/)

- Zero-config deployments
- Built-in CI/CD
- Preview deployments for pull requests
- Global CDN by default
- Tight Next.js integration

<!-- section -->
### 2. Control

- [Vercel](https://vercel.com/) gives you a polished experience within its ecosystem
- [Coolify](https://coolify.io/) gives you full control because you own the server

That control comes with responsibility, but also flexibility.

<!-- section -->
### 5. Production reality

This is the part most comparisons skip.

[Vercel](https://vercel.com/) is excellent for:

- Prototypes
- Marketing sites
- Frontend-heavy apps

[Coolify](https://coolify.io/) starts to make more sense when your system includes:

- Background jobs
- APIs
- Databases
- Scheduled tasks
- Multiple services working together
- Deployment and infrastructure notifications

At that point, deployment isn't just about shipping code, it's about designing infrastructure.

<!-- section -->
## The Hybrid Approach (What I Actually Do Most)

Most real-world setups land somewhere in the middle.

- Frontend -> [Vercel](https://vercel.com/)
- Backend + services -> [Coolify](https://coolify.io/)

This gives you:

- Fast deployments
- Strong developer experience
- Full control over your backend
- Flexibility as your system grows

It's honestly the best balance for a lot of projects.

<!-- section -->
## What Is Hydrogen?

[Hydrogen](https://shopify.dev/docs/custom-storefronts/hydrogen) is Shopify's React-based framework for building **headless storefronts**.

Headless means your frontend is completely decoupled from Shopify's backend. Shopify handles products, inventory, orders, and checkout — but your frontend is a custom React app that pulls data via the [**Storefront API**](https://shopify.dev/docs/api/storefront).

Hydrogen is built on top of [Remix](https://remix.run/), so if you've used Remix before, it will feel familiar.

<!-- section -->
## Liquid vs Hydrogen: Which One Do You Use?

| | Liquid | Hydrogen |
|---|---|---|
| Language | [Liquid templates](https://shopify.dev/docs/themes/liquid/reference) | React + [Remix](https://remix.run/) |
| Rendering | Server-rendered by Shopify | SSR/streaming via [Remix](https://remix.run/) |
| Hosting | Shopify handles it | You deploy it ([Oxygen](https://shopify.dev/docs/custom-storefronts/oxygen), Vercel, etc.) |
| Flexibility | Limited to theme structure | Full control |
| Setup time | Fast | Longer |
| Best for | Standard stores | Custom storefront experiences |

The honest answer: **most client projects are fine with Liquid**. If they need a fully custom UI or are building something beyond a standard store, that's when Hydrogen makes sense.

<!-- section -->
### 5. Content management

With Liquid, the client edits content through the Shopify theme editor. With Hydrogen, you'll need to decide how they manage content — [Shopify metafields](https://shopify.dev/docs/apps/custom-data/metafields), a CMS like [Contentful](https://www.contentful.com/) or [Sanity](https://www.sanity.io/), or static content in the codebase.

<!-- section -->
### What each part does

**`section.settings`** — values configured at the section level. Things like a heading, background color, or layout option that apply to the whole section.

**`blocks`** — repeatable items inside the section. Each block has its own settings. In the testimonials example, each testimonial card is a block — the client can add, remove, and reorder them in the theme editor without touching code.

**`{{ block.shopify_attributes }}`** — always include this on block elements. It enables drag-to-reorder in the theme editor.

**`presets`** — defines what the section looks like when first added to a page. Setting default blocks means the client sees something useful immediately instead of an empty section.

<!-- section -->
## Quick Reference

| Hook | What it does | Re-renders on change? |
|---|---|---|
| [`useState`](https://react.dev/reference/react/useState) | Stores values the UI depends on | Yes |
| [`useEffect`](https://react.dev/reference/react/useEffect) | Runs side effects after render | No (triggers renders indirectly) |
| [`useRef`](https://react.dev/reference/react/useRef) | Stores values or DOM refs | No |
| [`useMemo`](https://react.dev/reference/react/useMemo) | Caches expensive computations | No |
| [`useCallback`](https://react.dev/reference/react/useCallback) | Caches functions | No |
| [Custom hook](https://react.dev/learn/reusing-logic-with-custom-hooks) | Encapsulates reusable stateful logic | Depends on what's inside |

<!-- section -->
### Comparing the two queries

The relational version groups rows with plain SQL.

```sql
SELECT category, SUM(quantity) AS total
FROM orders
WHERE status = 'shipped'
GROUP BY category
ORDER BY total DESC;
```

<!-- section -->
### The controller

The controller reads the request and sends the response.

```js
export async function getUser(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'Not found' });
  res.json(user);
}
```

<!-- section -->
### Save your work

```sh
git commit -m "message"
```

<!-- section -->
### Look at the history

```sh
git log --oneline
```
