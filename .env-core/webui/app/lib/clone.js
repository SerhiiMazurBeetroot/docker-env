// Clone site rules shared by the page and the server (sh/system/webui/webui_clone.sh).

// Site types that can be cloned.
export const CLONE_TYPES = new Set(["wordpress", "projects", "bedrock", "php", "nextjs", "directus"]);

// What a clone copies, per type, for the dialog.
export const CLONE_COPIES = {
	wordpress: "wp-content (themes, plugins, uploads) and the database",
	projects: "wp-content (themes, plugins, uploads) and the database",
	bedrock: "the app folder and the database",
	php: "the app folder",
	nextjs: "the project files (not node_modules or .next); the image is rebuilt",
	directus: "the backend folder (uploads, extensions) and the database",
};

// A short site name, as the create form takes it: letters, digits and dashes.
export function cleanCloneName(value) {
	const name = String(value ?? "").trim().toLowerCase().replace(/_/g, "-");
	return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(name) ? name : "";
}

// First free "<name>-copy", "<name>-copy-2", ... for the dialog's suggestion.
export function suggestCloneName(domain, taken = []) {
	const used = new Set(taken);
	let name = `${domain}-copy`;
	for (let i = 2; used.has(name); i += 1) name = `${domain}-copy-${i}`;
	return name;
}
