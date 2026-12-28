// Next owns the two shared editor text imports; hosted builds have no Vite types.
declare module '*workspace.css?raw' {
  const stylesheet: string;
  export default stylesheet;
}

declare module '*gaming-split.css?raw' {
  const stylesheet: string;
  export default stylesheet;
}
