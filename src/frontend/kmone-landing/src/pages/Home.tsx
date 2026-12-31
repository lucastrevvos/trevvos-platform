import { useState } from "react";
import {
  ArrowDown, ArrowUpRight, ChartNoAxesCombined, CircleHelp, Fuel, Gauge,
  MapPin, MapPinned, Mic, Navigation, Plus, Radar, Route, ShieldCheck, Target,
} from "lucide-react";
import driver from "../assets/appcelulardriver.webp";
import phone from "../assets/appcelular.webp";
import { play } from "../play";

const tools = [
  [Route, "Km sem passageiro", "Registre o tempo e a distância de um deslocamento sem receita, como a volta de uma região com pouca demanda."],
  [Fuel, "Combustível e despesas", "Anote abastecimentos e outros gastos. Compare o que entrou com os custos que você registrou no período."],
  [Navigation, "Corridas particulares", "Meça o trajeto e o tempo, informe quanto recebeu e salve a corrida junto com as demais."],
  [Target, "Meta diária", "Defina quanto quer ganhar hoje e veja quanto falta com base nas corridas salvas."],
  [Mic, "Copiloto por voz", "Use o microfone para consultar o dia ou definir uma meta. Ative os avisos por voz para ofertas acima do seu mínimo por km."],
  [MapPinned, "Alertas de trajeto", "Adicione vias ou regiões à lista de bloqueio para receber um aviso quando o app identificar esses locais."],
] as const;

const questions = [
  ["O KM One é gratuito?", "Sim. O app está disponível para Android, sem cartão e sem assinatura. A partir da versão 1.0.18, é preciso entrar com o Google e informar o estado e a cidade onde você trabalha."],
  ["Já uso o KM One. O que muda ao atualizar?", "Se você usava a versão 1.0.17, atualize pela Play Store sem desinstalar. Escolha com cuidado a conta Google no primeiro acesso. O histórico deste aparelho fica vinculado a ela. Use a mesma conta nas próximas vezes. O login por si só não transfere o histórico para outro celular."],
  ["O radar aceita ou recusa corridas?", "Você decide no aplicativo de corrida. Com sua permissão, o Serviço de Acessibilidade do Android permite ao KM One ler ofertas na tela. O reconhecimento de texto acontece no aparelho e pode falhar. Confira os dados no app de origem e só interaja com a tela em segurança."],
  ["Como o KM One identifica o município da oferta?", "Se embarque e destino indicarem a mesma cidade e estado, vale essa cidade. Se faltarem dados e não houver conflito, vale a cidade de trabalho que você informou. Ofertas com municípios conflitantes ficam no aparelho."],
  ["Quais dados das ofertas podem ser enviados?", "Se você autorizar, a Trevvos recebe dados vinculados à sua conta para gerar estatísticas por município. Eles incluem identificador da oferta, plataforma, horário, valor, município, origem dessa informação, dados da autorização e, quando disponíveis, tempos e distâncias. Esse envio não inclui imagens, texto bruto da tela, endereços completos nem coordenadas de GPS."],
  ["Meus registros ficam só no celular?", "A partir da versão 1.0.21, você pode autorizar uma cópia dos registros antigos e novos na sua conta Trevvos. Em Configurações → Sincronização, é possível pausar sem apagar a cópia. A versão 1.0.21 ainda não restaura o histórico em outro aparelho."],
  ["Sincronizar meus registros já inclui minhas corridas nas estatísticas?", "Não. A comparação mensal por plataforma e município de atuação exige uma autorização separada e considera apenas novas corridas elegíveis. Em Configurações → Estatísticas de corridas, você pode sair da comparação e continuar sincronizando seus registros."],
  ["Posso usar o radar sem compartilhar ofertas?", "Sim. Entrar com o Google e permitir a leitura de tela não autorizam o envio de ofertas. Na versão 1.0.21, você pode interromper o envio em Configurações → Ofertas e município. Isso impede novos envios e preserva os dados que já foram recebidos. As estatísticas de uso do app têm um controle separado."],
] as const;

function Download() {
  return <a href={play} className="km-download"><svg width="22" height="24" viewBox="0 0 22 24" fill="currentColor" aria-hidden="true"><path d="M1 1.7v20.6L11.3 12ZM2.2.8l10.2 10.1 3.1-3.1ZM2.2 23.2l13.3-7-3.1-3.1Zm11.3-11.2 3.4 3.4 4-2.2q1.8-1.2 0-2.4l-4-2.2Z"/></svg>Baixar grátis na Google Play</a>;
}

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function Simulator() {
  const [fare, setFare] = useState(24);
  const [pickup, setPickup] = useState(2);
  const [trip, setTrip] = useState(8);
  const total = pickup + trip;
  const controls = [
    ["Valor da oferta", fare, setFare, 1, 150, 0.5, money.format(fare)],
    ["Até o embarque", pickup, setPickup, 0, 20, 0.5, decimal.format(pickup) + " km"],
    ["Com passageiro", trip, setTrip, 0.5, 60, 0.5, decimal.format(trip) + " km"],
  ] as const;

  return (
    <section id="simulador" className="km-band">
      <div className="km-wrap km-section">
        <p className="km-kicker"><Gauge/> Simulador de oferta</p>
        <h2>A busca pelo passageiro também conta.</h2>
        <p className="km-lead">Ajuste os valores e veja quanto rende cada quilômetro, desde a saída para buscar o passageiro.</p>
        <div className="km-sim">
          <div className="km-controls">
            {controls.map(([label, value, change, min, max, step, display]) => (
              <label key={label}>
                <span>{label} <b>{display}</b></span>
                <input type="range" aria-label={label} aria-valuetext={display} min={min} max={max} step={step} value={value} onChange={e => change(e.currentTarget.valueAsNumber)} />
              </label>
            ))}
          </div>
          <div className="km-result">
            <div className="km-track" aria-hidden="true">
              <span style={{ width: (pickup / total * 100) + "%" }} />
              <MapPin size={23}/>
            </div>
            <div className="km-key"><span>Embarque</span><span>Viagem</span></div>
            <p>Ganho bruto por km</p>
            <output aria-live="polite"><strong>{money.format(fare / total)}</strong> / km</output>
            <p>{money.format(fare)} ÷ {decimal.format(total)} km no total</p>
            <small>Exemplo ilustrativo, antes de combustível e outras despesas.</small>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Home() {
  return (
    <div className="km-home">
      <section className="km-hero km-wrap">
        <div className="km-copy">
          <p className="km-kicker"><Radar/> Para motoristas da Uber e da 99</p>
          <h1>Essa corrida<br/><em>vale a pena?</em></h1>
          <p className="km-lead">Veja o valor por km, a distância até o embarque e o tempo estimado da viagem. Depois, acompanhe seus ganhos, gastos e metas no KM One.</p>
          <div className="km-actions">
            <Download/>
            <a href="#simulador" className="km-link">Simular oferta <ArrowDown size={17}/></a>
          </div>
          <p className="km-note">Android · Sem cartão ou assinatura<br/>Na nova versão, o login com Google é obrigatório. Informe também o estado e a cidade onde você trabalha.</p>
        </div>
        <div className="km-photo">
          <img src={driver} alt="Motorista mostrando o painel do KM One com o progresso da meta diária" width="1122" height="1402" fetchPriority="high"/>
        </div>
      </section>

      <Simulator/>

      <section id="recursos" className="km-wrap km-section">
        <div className="km-flow">
          <img src={phone} alt="Painel do KM One com radar, ganhos do dia e indicadores de corridas" loading="lazy" width="1122" height="1402"/>
          <div>
            <p className="km-kicker"><ChartNoAxesCombined/> Como funciona</p>
            <h2>Da primeira oferta ao resumo do dia.</h2>
            <ol className="km-steps">
              <li><h3>Analise a oferta no Radar</h3>Escolha captura manual ou automática. Confira o valor por km e por hora e veja se a oferta atinge seu mínimo por km. Você decide se aceita a corrida.</li>
              <li><h3>Revise as ofertas em Vistas</h3>Confira os detalhes do que apareceu na tela. Salve as corridas que realizou e ignore as demais.</li>
              <li><h3>Confira seus Registros</h3>Consulte o histórico e os resumos por período. Uma oferta capturada só entra nos ganhos quando você salva a corrida.</li>
            </ol>
          </div>
        </div>
        <h2>O que mais entra na sua conta?</h2>
        <div className="km-features">
          {tools.map(([Icon, title, desc]) => <div key={title}><Icon aria-hidden="true"/><h3>{title}</h3><p>{desc}</p></div>)}
        </div>
      </section>

      <section id="acesso" className="km-band">
        <div className="km-wrap km-section km-access">
          <div>
            <p className="km-kicker"><ShieldCheck/> Conta e privacidade</p>
            <h2>Como começar na nova versão</h2>
            <p className="km-lead">Já usa o KM One? Atualize pela Google Play sem desinstalar o app nem limpar os dados.</p>
            <a className="km-link" href="/privacidade/">Ler a política de privacidade <ArrowUpRight size={17}/></a>
          </div>
          <ol className="km-steps">
            <li><h3>Entre com o Google</h3>A partir da versão 1.0.18, o login é obrigatório. Use a conta que pretende manter. O histórico local fica vinculado a ela neste aparelho.</li>
            <li><h3>Informe onde você trabalha</h3>Selecione seu estado e município de atuação para concluir o cadastro.</li>
            <li><h3>Escolha o que enviar</h3>Na versão 1.0.21, você pode guardar uma cópia do histórico na conta e decidir separadamente se quer compartilhar novas ofertas. Os envios autorizados podem ocorrer em segundo plano. Você pode usar o radar sem participar.</li>
          </ol>
        </div>
      </section>

      <section id="duvidas" className="km-wrap km-section km-faq">
        <div><p className="km-kicker"><CircleHelp/> Dúvidas frequentes</p><h2>Antes de sair para rodar</h2></div>
        <div>
          {questions.map(([q, answer]) => <details key={q}><summary>{q}<Plus aria-hidden="true"/></summary><p>{answer}</p></details>)}
          <details><summary>Como solicito a exclusão da minha conta?<Plus aria-hidden="true"/></summary>
            <p>Você pode fazer o pedido mesmo sem o aplicativo instalado. Veja as instruções no login ou em Configurações → Minha conta na versão 1.0.21. Na 1.0.20, procure Privacidade.
              <a href="/privacidade/#excluir-conta">Como excluir a conta e os dados associados</a></p>
          </details>
        </div>
      </section>

      <section id="baixar" className="km-end">
        <div className="km-wrap">
          <h2>Quanto rendeu seu dia?</h2>
          <p>Acompanhe desde o primeiro quilômetro com o KM One para Android.</p>
          <Download/>
          <p className="km-note">Grátis · A nova versão exige login com Google</p>
        </div>
      </section>
    </div>
  );
}
