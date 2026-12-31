import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import i18next from "eslint-plugin-i18next";

const hexColour = "/#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/";
const hexMessage = "Use a design token (such as bg-lime or var(--km-carbon)), not a hex colour.";
const hexRules = [
  { selector: `Literal[value=${hexColour}]`, message: hexMessage },
  { selector: `TemplateElement[value.raw=${hexColour}]`, message: hexMessage },
  { selector: `JSXText[value=${hexColour}]`, message: hexMessage },
];

// Corners, rings, shadows, dashed edges and blur come from the recipes in globals.css, so every
// screen looks the same. rounded-full stays allowed for dots.
const oneOffClass = "/(^|[\\s:])(rounded(?!-full\\b)\\b|shadow(-|\\s|$)|ring(-|\\s|$)|border-dashed|backdrop-)/";
const oneOffMessage =
  "Use a recipe from globals.css (such as raised, item, field, card, float, slot or tag), not a one-off corner, ring, shadow or blur class.";
const recipeRules = [
  { selector: `Literal[value=${oneOffClass}]`, message: oneOffMessage },
  { selector: `TemplateElement[value.raw=${oneOffClass}]`, message: oneOffMessage },
];

// The code font is for real code only: <code> and <pre>. A path or key field takes it from CODE_FONT
// or CODE_FIELD in components/code-field.ts. Numbers, names, counts and keys are in the main font.
const monoClass = "/(^|[\\s:])font-mono(\\s|$)/";
const monoMessage = "The code font is for real code: use <code> or <pre>, or CODE_FIELD from components/code-field for a path or key field. Numbers get tabular-nums.";
// Any string that names it, also one kept in a variable or passed to cva(), except in the class list of
// a <code> or <pre>.
const onCode = 'JSXOpeningElement[name.name=/^(code|pre)$/] > JSXAttribute[name.name="className"] *';
const monoRules = [
  { selector: `Literal[value=${monoClass}]:not(${onCode})`, message: monoMessage },
  { selector: `TemplateElement[value.raw=${monoClass}]:not(${onCode})`, message: monoMessage },
];

// Every box that scrolls is a <ScrollArea>, so every scroll bar is the same thin floating bar.
const browserScroll = "/(^|[\\s:])overflow-([xy]-)?(auto|scroll)(\\s|$)/";
const scrollMessage = "Wrap what scrolls in <ScrollArea> from components/ui/scroll-area, so its bar matches every other one.";
const scrollRules = [
  { selector: `Literal[value=${browserScroll}]`, message: scrollMessage },
  { selector: `TemplateElement[value.raw=${browserScroll}]`, message: scrollMessage },
];

// The browser's own tooltip looks like no part of the app and lies over its menus. Elements, and the components that hand
// every prop on to one. A frame keeps its title: it is the name a screen reader says.
const plainTip = "Never the browser's own tooltip: use <Tip> from components/tip, or data-says for a name that may be cut off and in a long list (components/says).";
const tipRules = [
  { selector: 'JSXOpeningElement[name.name=/^([a-z].*|Button|Link|ActionButton|ActionLink|DropdownMenu.*)$/]:not([name.name="iframe"]) > JSXAttribute[name.name="title"]', message: plainTip },
  { selector: 'JSXOpeningElement[name.object.name="motion"] > JSXAttribute[name.name="title"]', message: plainTip },
  { selector: 'JSXOpeningElement[name.name="title"]', message: plainTip },
];

// Cards, notes, bars and the Look panel on the 3D stage keep one control height, 28 px, so every
// card is as compact as the next.
const stageMessage = 'Controls on the 3D stage are 28 px: give a Button size="sm" or "icon-sm", a Segmented size="sm", and an Input the class h-7.';
const stageRules = [
  { selector: 'JSXOpeningElement[name.name="Button"]:not(:has(JSXAttribute[name.name="size"]))', message: stageMessage },
  { selector: 'JSXOpeningElement[name.name="Input"]:not(:has(JSXAttribute[name.name="className"][value.value=/(^|\\s)h-7(\\s|$)/]))', message: stageMessage },
  { selector: 'JSXOpeningElement[name.name="Segmented"]:not(:has(JSXAttribute[name.name="size"]))', message: stageMessage },
  { selector: 'CallExpression[callee.name="buttonVariants"]:not(:has(Property[key.name="size"]))', message: stageMessage },
];

// A text read while its file loads would stay in the language of that moment, and so would one a getter
// gives once it is copied out. A function gives it anew each time a screen is drawn.
const earlyText = "Read a text with t() when the screen is drawn: put it in a component or a function, such as `const themes = () => [...]`.";
const textRules = [
  { selector: 'CallExpression[callee.name="t"]:not(:function *)', message: earlyText },
  { selector: 'Property[kind="get"] CallExpression[callee.name="t"]', message: earlyText },
];

// The files whose texts are not in packages/words, because no person reads them in their own language.
const englishFiles = [
  // The words of the helper are in packages/words too, but its code is full of names, addresses and logs.
  "src/{app/api,server}/**",
  "src/*.ts",
  // The page of the brand itself, and a bug report, which the Kinemate team reads.
  "src/app/brand/**",
  "src/lib/links.ts",
  // Drawings, with no words in them.
  "src/components/icons/**",
  "src/**/*.test.{ts,tsx}",
];
// What looks like a text but is code: names, addresses, sizes, and what these calls and props take.
const notText = {
  words: {
    exclude: [
      ..."[^A-Za-z]*,[a-z][\\w./:#@-]*,[A-Z0-9_-]+,-?\\d+(\\.\\d+)?(px|rem|em|%|ms|s|deg|p)".split(","),
      // Our own name is the same in every language.
      "\\s*Kinemate\\s*",
      "use client",
      // Addresses, and what stands after one.
      "/.*",
      "data:.*",
      "[?&]?\\w+=",
      "; path=[^]*",
      // Markup, and the name of a kind of error.
      "[^]*(=\"|\"/?>)[^]*",
      "\\w+Error",
      // The start of a secret key.
      "sk-[a-z-]*…",
      // A list of classes, a selector, a value of a style and a piece of one.
      "([a-z@\\-][^A-Z]*)?[a-z]-(\\d|\\[)[^]*",
      "\\[[a-z-]+(=.*)?\\]?",
      "([^A-Za-z]|px)*(var|round|color-mix|calc|min|max|url|(linear|radial)-gradient|translate[XY]?|rotate)\\([^]*",
      "([^A-Za-z]|px)*(transform|opacity|visibility):[^]*",
      "([^A-Za-z]|px|1fr|transparent)*",
      "[^A-Za-z]*\\d+cq[wh][^]*",
      // A line drawn in SVG, a way along an axis, and a new line.
      "([MLHVCSQTAZmlhvcsqtaz][\\d\\s.,-]+)+[Zz]?",
      "[+-][xyz]",
      "(\\\\n)+",
    ],
  },
  callees: {
    exclude: [
      ..."t cn cva clsx useShortcut useKept useThumb useMedia animate dynamic redirect Error DOMException RegExp Symbol matchMedia".split(" "),
      "[^]*(console|api|router|Intl)\\.\\w+",
      "[^]*\\.(querySelector|querySelectorAll|closest|matches|addEventListener|removeEventListener|setAttribute|getAttribute|setProperty|getPropertyValue|getContext|getModifierState)(<.*>)?",
      "[^]*\\.(startsWith|endsWith|includes|split|join|replace|replaceAll|test|match)",
    ],
  },
  // `evidence` is a finding's reason in motion.json: Kinora reads it, and no screen shows it for a move made by hand.
  "object-properties": { exclude: "evidence className transition ease type key keys id href font clipPath transform willChange borderRadius boxShadow filter background variable toast".split(" ") },
  "jsx-attributes": { exclude: "className viewportClassName style type variant size side align href rel target role id name d keys aria-live aria-describedby data-.*".split(" ") },
};

const diskImports = ["fs", "node:fs", "fs/promises", "node:fs/promises"].map((name) => ({
  name,
  message: "Screen code never touches the disk. Use packages/workspace.",
}));
const helperImports = [
  { name: "@kinemate/ai", message: "Screens never use @kinemate/ai. Ask the helper through /api/provider." },
  { name: "@kinemate/geometry", message: "Screens never start the worker. Ask the helper through the jobs routes." },
  { name: "@kinemate/programs", message: "Screens never start programs. Only the helper does." },
  { name: "@kinemate/library", message: "Screens never download samples. Ask the helper through /api/samples." },
  { name: "@kinemate/speech", message: "Screens never load speech models. Ask the helper through /api/speech." },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [...diskImports, ...helperImports],
        },
      ],
      "no-restricted-syntax": ["error", ...hexRules, ...recipeRules, ...scrollRules, ...monoRules, ...textRules, ...tipRules],
    },
  },
  {
    files: ["src/components/model/**/*.tsx", "src/components/look/**/*.tsx"],
    ignores: ["src/**/*.test.tsx"],
    rules: { "no-restricted-syntax": ["error", ...hexRules, ...recipeRules, ...scrollRules, ...monoRules, ...textRules, ...tipRules, ...stageRules] },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: englishFiles,
    plugins: { i18next },
    rules: { "i18next/no-literal-string": ["error", { framework: "react", mode: "all", "should-validate-template": true, message: "Put this text in packages/words and show it with t().", ...notText }] },
  },
  {
    // Only the helper, its routes and src/server, starts programs and reads the keychain.
    files: ["src/app/api/**/*.ts", "src/server/**/*.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: { "no-restricted-imports": ["error", { paths: diskImports }] },
  },
  {
    // The brand page shows the logo kit on its own boards, outside the app's look.
    files: ["src/app/brand/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...hexRules] },
  },
  globalIgnores([".next/**", ".share-player/**", "out/**", "build/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
