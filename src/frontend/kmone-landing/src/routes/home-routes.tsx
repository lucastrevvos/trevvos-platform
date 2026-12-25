import { Route, Routes } from "react-router";
import { Home } from "../pages/Home";
import { Layout } from "../components/Layout";

import { TermosUso } from "../components/modals/TermoDeUso";

export function HomeRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route
          path="termos"
          element={<article className="mx-auto max-w-3xl px-6 py-12"><TermosUso /></article>}
        />
      </Route>
    </Routes>
  );
}
