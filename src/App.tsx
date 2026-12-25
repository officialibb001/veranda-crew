import { product } from "./product/app";
import { Studio } from "./studio/kit";

export default function App() {
  return <Studio product={product} />;
}
