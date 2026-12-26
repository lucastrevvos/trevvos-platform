import { useState, type ReactNode } from "react";
import { Outlet } from "react-router";

import logo from "../assets/kmone.webp";
import { play } from "../play";
import { Contato } from "./modals/Contato";
import { InformacoesLegais } from "./modals/InformacoesLegais";
import { Modal } from "./modals/Modal";

export function Layout() {
  const [modalContent, setModalContent] = useState<ReactNode>(null);

  function openModal(type: ReactNode) {
    switch (type) {
      case "informacoeslegais":
        setModalContent(<InformacoesLegais />);
        break;
      case "contato":
        setModalContent(<Contato />);
        break;
      default:
        setModalContent(null);
    }
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[var(--bg-main)] text-[var(--text-main)]">
      <header className="km-header">
        <div className="km-wrap">
          <a href="/" className="km-brand"><img src={logo} alt="" width="53" height="44" />KM ONE</a>
          <nav aria-label="Seções da página inicial">
            <a href="/#simulador">Simulador</a>
            <a href="/#recursos">Recursos</a>
            <a href="/#acesso">Como começar</a>
            <a href="/#duvidas">Dúvidas</a>
          </nav>
          <a href={play} className="km-install">Baixar grátis</a>
        </div>
      </header>

      <main className="w-full">
        <Outlet />
      </main>

      <footer className="w-full border-t border-white/10 bg-[#02080B] py-10 text-[var(--text-muted)]">
        <div className="mx-auto max-w-7xl space-y-5 px-4 text-center sm:px-6 lg:px-8">
          <p className="text-sm leading-6">
            © {new Date().getFullYear()} KM One • Todos os direitos reservados
            <br />
            Um app do ecossistema{" "}
            <a
              href="https://www.trevvos.com.br"
              target="_blank"
              rel="noreferrer"
              className="font-bold text-white transition hover:text-[var(--green-main)]"
            >
              TREVVOS
            </a>
          </p>
          <nav className="flex flex-col justify-center gap-4 text-sm md:flex-row flex-wrap">
            <a
              href="/privacidade/"
              className="transition hover:text-[var(--green-main)]"
            >
              Política de Privacidade
            </a>
            <a href="/privacidade/#excluir-conta" className="hover:text-white">Excluir conta e dados</a>
            <a
              href="/termos"
              className="cursor-pointer transition hover:text-[var(--green-main)]"
            >
              Termos de Uso
            </a>
            <button
              type="button"
              onClick={() => openModal("informacoeslegais")}
              className="cursor-pointer transition hover:text-[var(--green-main)]"
            >
              Informações Legais
            </button>

            <button
              type="button"
              onClick={() => openModal("contato")}
              className="cursor-pointer transition hover:text-[var(--green-main)]"
            >
              Contato
            </button>
          </nav>
        </div>
      </footer>

      {modalContent && (
        <div>
          <Modal onClose={() => setModalContent(null)}>{modalContent}</Modal>
        </div>
      )}
    </div>
  );
}
