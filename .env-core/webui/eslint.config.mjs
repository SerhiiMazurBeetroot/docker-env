// ESLint flat config. Next.js 16 removed `next lint`; run `npm run lint`.
// ESLint stays on 9: the import, jsx-a11y and react plugins inside
// eslint-config-next 16 declare peer support up to ESLint 9 only.
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

const config = [
	...nextCoreWebVitals,
	{
		ignores: [".next/**", "node_modules/**", "next-env.d.ts"],
	},
	{
		rules: {
			// No setState straight in an effect body. Saved browser settings are read with
			// useSyncExternalStore (app/lib/storedValue.js), values that follow a prop are
			// derived while rendering, and fetches set state in their promise callbacks.
			"react-hooks/set-state-in-effect": "error",
			// A name used but never imported or declared. Otherwise it only shows up as a
			// ReferenceError when the page renders.
			"no-undef": "error",
			// Pages Router rule. app/layout.js is the root layout, so its font
			// link already applies to every page.
			"@next/next/no-page-custom-font": "off",
		},
	},
];

export default config;
