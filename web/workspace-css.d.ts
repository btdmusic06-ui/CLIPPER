// Next's Webpack rule imports the shared editor stylesheet as text.
declare module '*workspace.css?raw' {
  const stylesheet: string;
  export default stylesheet;
}
