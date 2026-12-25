import { RECIPES } from './bake.js';

self.onmessage = ({ data: { name, pixels } }) => {
  const { color, normal } = RECIPES[name](pixels);
  self.postMessage({ name, color, normal }, [color.buffer, ...(normal ? [normal.buffer] : [])]);
};
