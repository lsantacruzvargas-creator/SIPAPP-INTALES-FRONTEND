import { prioridadSC } from "../../utils/compras";

export default function BadgePrioridad({ valor }) {
  const p = prioridadSC(valor);
  return <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${p.clase}`}>{p.label}</span>;
}
