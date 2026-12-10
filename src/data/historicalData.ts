import { BattleId, Faction, HistoricalDossier } from '../types/game';

export const DOSSIERS: Record<`${BattleId}_${Faction}`, HistoricalDossier> = {
  iquique_chile: {
    battle: 'iquique',
    faction: 'chile',
    title: 'Combate Naval de Iquique',
    datePlace: '21 de mayo de 1879 — Rada de Iquique (08:30 AM)',
    commander: 'Capitán de Fragata Arturo Prat Chacón',
    unitOrShip: 'Corbeta Esmeralda (Madera, 1855 · 850 t · 12 cañones de 32/40 lb)',
    enemyCommander: 'Capitán de Navío Miguel Grau Seminario',
    enemyUnit: 'Monitor Blindado Huáscar (Acero 4,5"-5,5" · 2 cañones Armstrong 300 lb + Espolón)',
    summary:
      'Con sus calderas averiadas limitando su andar a apenas 3–4 nudos, la vieja corbeta de madera Esmeralda sostiene un combate desigual frente al moderno monitor blindado Huáscar. Tu única ventaja es tu rápida batería de andanadas laterales, la cercanía a la costa y el coraje para intentar el abordaje si el monitor se aproxima para espolonear.',
    objectives: [
      'Mantener la Esmeralda a flote maniobrando para evitar el espolón de proa del Huáscar.',
      'Castigar al monitor con andanadas completas de babor y estribor [Clic Izq] sobre su torre y línea de flotación.',
      'Controlar incendios e inundaciones con las bombas de achique [R] e intentar el abordaje [E] a corta distancia.',
    ],
    weaponSpecs: 'Andanadas de 6 cañones por banda · Alcance efectivo 1.200 m · Recarga rápida (6,5 s)',
    controls: [
      { key: 'W / S', action: 'Telégrafo de máquinas (Avante / Atrás)' },
      { key: 'A / D', action: 'Timón a Babor / Estribor' },
      { key: 'Ratón + Rueda', action: 'Apuntar cañones y zoom táctico' },
      { key: 'Clic Izquierdo', action: 'Disparar andanada / batería orientada' },
      { key: 'R', action: 'Control de daños (achique e incendios)' },
      { key: 'E', action: 'Ordenar abordaje al contacto' },
      { key: 'C', action: 'Alternar vista táctica / cubierta' },
    ],
  },

  iquique_peru: {
    battle: 'iquique',
    faction: 'peru',
    title: 'Combate Naval de Iquique',
    datePlace: '21 de mayo de 1879 — Rada de Iquique (08:30 AM)',
    commander: 'Capitán de Navío Miguel Grau Seminario',
    unitOrShip: 'Monitor Blindado Huáscar (1.745 t · Blindaje 4,5"-5,5" · 12,25 nudos)',
    enemyCommander: 'Capitán de Fragata Arturo Prat Chacón',
    enemyUnit: 'Corbeta Esmeralda (Casco de madera · 12 cañones en banda)',
    summary:
      'Al mando del monitor acorazado Huáscar debes romper el bloqueo de Iquique. Tu blindaje británico desvía la mayoría de los tiros ligeros de la Esmeralda, mientras tu torre giratoria Coles monta dos formidables cañones Armstrong de 300 libras y tu proa armada con espolón puede decidir el combate de un solo golpe certero.',
    objectives: [
      'Orientar la torre giratoria Coles y perforar la corbeta chilena con granadas de 300 lb [Clic Izq].',
      'Alinear la proa a máxima máquina [W x3] para ejecutar un espolonazo decisivo contra el casco de madera.',
      'Vigilar tu blindaje ante fuegos de enfilada a quemarropa e impedir el abordaje enemigo.',
    ],
    weaponSpecs: 'Torre Coles (2× Armstrong 300 lb) + piezas laterales + Espolón de acero',
    controls: [
      { key: 'W / S', action: 'Telégrafo de máquinas (Avante / Atrás)' },
      { key: 'A / D', action: 'Timón a Babor / Estribor' },
      { key: 'Ratón + Rueda', action: 'Girar Torre Coles y apuntar alcance' },
      { key: 'Clic Izquierdo', action: 'Fuego de Torre Coles (300 lb)' },
      { key: 'Clic Derecho', action: 'Disparar piezas secundarias' },
      { key: 'R', action: 'Control de daños en cubierta' },
      { key: 'C', action: 'Alternar vista táctica / puente blindado' },
    ],
  },

  arica_chile: {
    battle: 'arica',
    faction: 'chile',
    title: 'Asalto y Toma del Morro de Arica',
    datePlace: '7 de junio de 1880 — Morro de Arica (05:30 AM, Camanchaca)',
    commander: 'Coronel Pedro Lagos / Tte. Coronel Juan José San Martín',
    unitOrShip: 'Regimientos 3.° y 4.° de Línea (Fusil Comblain M1871 + Bayoneta)',
    enemyCommander: 'Coronel Francisco Bolognesi Cervantes',
    enemyUnit: 'Guarnición de Arica (Batallones Artesanos de Tacna, Granaderos y Baterías del Morro)',
    summary:
      'Antes del alba, cubiertos por la densa camanchaca costera, los regimientos chilenos avanzan sobre las defensas fortificadas y minadas de Arica. Combate con tu fusil monotiro Comblain, dirige a tu escuadra por entre parapetos de sacos de arena, evita los polvorines minados y corona la cima del Morro a la bayoneta.',
    objectives: [
      'Asaltar y capturar las fortificaciones exteriores: Fuerte Ciudadela y Fuerte del Este.',
      'Evitar los polvorines minados enterrados en las rutas de aproximación.',
      'Tomar la Batería del Morro en la cima del acantilado e izar el pabellón antes de agotar refuerzos.',
    ],
    weaponSpecs: 'Fusil belga Comblain M1871 (11 mm monotiro, bloque descendente) + Bayoneta triangular',
    controls: [
      { key: 'W A S D', action: 'Desplazarse / Sprint [Shift] / Agacharse [C]' },
      { key: 'Clic Izq / Der', action: 'Disparar / Apuntar con alza metálica' },
      { key: 'R / F / H', action: 'Recargar (1 tiro) / Bayoneta / Vendaje' },
      { key: 'V', action: 'Alternar 1.ª Persona ↔ 3.ª Persona' },
      { key: '1 2 3 4', action: 'Órdenes a escuadra (Seguir, Asaltar, Cubrir, Carga)' },
      { key: 'E', action: 'Usar cañón Parrott capturado' },
    ],
  },

  arica_peru: {
    battle: 'arica',
    faction: 'peru',
    title: 'Defensa del Morro de Arica',
    datePlace: '7 de junio de 1880 — Morro de Arica (05:30 AM, Camanchaca)',
    commander: 'Coronel Francisco Bolognesi / Coronel Alfonso Ugarte',
    unitOrShip: 'Guarnición de Arica (Fusil Chassepot / Peabody + Baterías Parrott y Polvorines)',
    enemyCommander: 'Coronel Pedro Lagos',
    enemyUnit: 'Brigada de Asalto Chilena (Regimientos 3.° y 4.° de Línea)',
    summary:
      'Aislados tras la derrota de Tacna, con el mar bloqueado a tus espaldas, la guarnición peruana jura cumplir sus deberes sagrados hasta quemar el último cartucho. Defiende Ciudadela y el Fuerte del Este entre la camanchaca, utiliza los cañones de costa Parrott y detona los polvorines para frenar la carga chilena.',
    objectives: [
      'Sostener Fuerte Ciudadela, Fuerte del Este y la Batería del Morro frente a las oleadas de asalto.',
      'Emplear los cañones Parrott de las baterías [E] y detonar los polvorines [E] cuando el enemigo cruce las líneas.',
      'Rechazar los asaltos hasta agotar las fuerzas de ataque chilenas.',
    ],
    weaponSpecs: 'Fusil Chassepot / Peabody-Martini (monotiro retrocarga) + Sable-bayoneta + Cañones Parrott',
    controls: [
      { key: 'W A S D', action: 'Desplazarse / Sprint [Shift] / Agacharse [C]' },
      { key: 'Clic Izq / Der', action: 'Disparar / Apuntar con alza metálica' },
      { key: 'R / F / H', action: 'Recargar (1 tiro) / Bayoneta / Vendaje' },
      { key: 'V', action: 'Alternar 1.ª Persona ↔ 3.ª Persona' },
      { key: '1 2 3 4', action: 'Órdenes a guarnición (Seguir, Contraatacar, Mantener, Carga)' },
      { key: 'E', action: 'Disparar cañón Parrott o detonar polvorín' },
    ],
  },
};

export const HISTORICAL_OUTCOMES: Record<`${BattleId}_${Faction}`, { win: string; lose: string }> = {
  iquique_chile: {
    win: 'Tras horas de cañoneo y maniobras desesperadas, el fuego concentrado de la Esmeralda logra inutilizar la torre y calderas del monitor, obligando al Huáscar a retirarse de la rada entre vítores desde la cubierta de madera.',
    lose: 'Con la cubierta en llamas e inundándose tras los espolonazos, Arturo Prat salta al abordaje gritando "¡Al abordaje, muchachos!". La Esmeralda se hunde en Iquique con su bandera al tope, sellando el máximo ejemplo naval de Chile.',
  },
  iquique_peru: {
    win: 'El espolón del monitor blindado Huáscar parte las cuadernas de la Esmeralda tras un combate de cuatro horas. Miguel Grau ordena rescatar de las aguas a los náufragos chilenos, ganándose el respeto como "El Caballero de los Mares".',
    lose: 'Los impactos certeros de la batería chilena y un audaz abordaje sobre la cubierta acorazada paralizan las máquinas del Huáscar, permitiendo a la corbeta chilena sostener el bloqueo de Iquique.',
  },
  arica_chile: {
    win: 'En apenas 55 minutos de combate feroz entre la camanchaca y las explosiones de polvorines, los regimientos 3.° y 4.° de Línea toman Ciudadela, Fuerte del Este y coronan el Morro de Arica, izando el pabellón chileno sobre el Pacífico.',
    lose: 'Las minas y el fuego cruzado de las baterías peruanas desde los parapetos detienen la escalada por la pendiente oriental, obligando a la brigada chilena a replegarse hacia la pampa.',
  },
  arica_peru: {
    win: 'Cumpliendo el juramento de quemar el último cartucho, los defensores de Arica sostienen la línea con polvorines y cargas a la bayoneta, quebrando el impulso de los regimientos atacantes sobre la meseta del Morro.',
    lose: 'Superados tras una defensa heroica cuerpo a cuerpo en Ciudadela y el Fuerte del Este, caen Bolognesi y la guarnición en la cima del Morro ante el asalto final chileno de junio de 1880.',
  },
};
