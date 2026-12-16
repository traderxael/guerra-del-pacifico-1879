import { BattleId, Faction, HistoricalDossier } from '../types/game';

export const DOSSIERS: Record<`${BattleId}_${Faction}`, HistoricalDossier> = {
  iquique_chile: {
    battle: 'iquique',
    faction: 'chile',
    title: 'Combate Naval de Iquique',
    datePlace: '21 de mayo de 1879 — Rada de Iquique (08:30 AM)',
    commander: 'Capitán de Fragata Arturo Prat Chacón',
    unitOrShip: 'Corbeta Esmeralda (Madera, 1855 · 850 t · 12 cañones lisos de 40 lb)',
    enemyCommander: 'Capitán de Navío Miguel Grau Seminario',
    enemyUnit: 'Monitor Blindado Huáscar (Acero 4,5"-5,5" · 2 cañones Armstrong 300 lb + Espolón)',
    summary:
      'Con dos calderas estalladas al maniobrar y su andar reducido a apenas 2 nudos, la vieja corbeta de madera Esmeralda sostiene un combate desigual frente al moderno monitor blindado Huáscar. Tu única ventaja es tu rápida batería de andanadas laterales, la cercanía a la costa y el coraje para intentar el abordaje si el monitor se aproxima para espolonear.',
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
      { key: 'R / M', action: 'Control de daños / Alternar minimapa' },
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
    unitOrShip: 'Monitor Blindado Huáscar (1.745 t a plena carga · Blindaje 4,5"-5,5" · 12,25 nudos en pruebas)',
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
      { key: 'Q', action: 'Disparar piezas secundarias' },
      { key: 'R / M', action: 'Control de daños / Alternar minimapa' },
      { key: 'C', action: 'Alternar vista táctica / puente blindado' },
    ],
  },

  angamos_chile: {
    battle: 'angamos',
    faction: 'chile',
    title: 'Combate Naval de Angamos',
    datePlace: '8 de octubre de 1879 — Punta Angamos, Antofagasta (09:20 AM)',
    commander: 'Comandante Juan José Latorre Benavente',
    unitOrShip: 'Fragata Blindada Almirante Cochrane (3.560 t · Casamata 9" · 6× Armstrong 250 lb)',
    enemyCommander: 'Contralmirante Miguel Grau Seminario',
    enemyUnit: 'Monitor Blindado Huáscar (Torre Coles 300 lb · Espolón)',
    summary:
      'Tras meses de correrías, la división chilena acorrala finalmente al monitor Huáscar frente a Punta Angamos. Al mando de la fragata blindada Almirante Cochrane —con el apoyo del Blanco Encalada cerrando por el flanco—, emplea tu potente batería central de casamata de 9 pulgadas para perforar la torre de mando y rendir al temido monitor.',
    objectives: [
      'Cerrar distancia con el Huáscar empleando la velocidad superior del Cochrane recién carenado.',
      'Alinearte de costado para descargar andanadas perforantes de 250 lb [Clic Izq] sobre su torre Coles.',
      'Coordinar el cerco junto al blindado Blanco Encalada hasta neutralizar al monitor peruano.',
    ],
    weaponSpecs: 'Casamata central blindada (9") · 6 cañones Armstrong de 250 lb con granada Palliser antiblindaje (3 por banda) + Espolón',
    controls: [
      { key: 'W / S', action: 'Telégrafo de máquinas (Avante / Atrás)' },
      { key: 'A / D', action: 'Timón a Babor / Estribor' },
      { key: 'Ratón + Rueda', action: 'Apuntar batería de casamata y zoom' },
      { key: 'Clic Izquierdo', action: 'Andanada perforante de 250 lb' },
      { key: 'Q', action: 'Piezas de caza y persecución' },
      { key: 'R / M', action: 'Control de daños / Alternar minimapa' },
      { key: 'C', action: 'Alternar vista táctica / puente blindado' },
    ],
  },

  angamos_peru: {
    battle: 'angamos',
    faction: 'peru',
    title: 'Combate Naval de Angamos',
    datePlace: '8 de octubre de 1879 — Punta Angamos, Antofagasta (09:20 AM)',
    commander: 'Contralmirante Miguel Grau Seminario',
    unitOrShip: 'Monitor Blindado Huáscar (1.745 t a plena carga · Torre Coles 300 lb · Espolón)',
    enemyCommander: 'Comandante Juan José Latorre / Galvarino Riveros',
    enemyUnit: 'Blindados Almirante Cochrane y Blanco Encalada (Casamata 9" · 250 lb)',
    summary:
      'Sorprendido al alba frente a Punta Angamos entre dos divisiones navales chilenas, el Huáscar enfrenta en solitario a dos formidables fragatas blindadas gemelas. Maniobra con maestría para no quedar entre dos fuegos, concentra la torre Coles de 300 libras sobre el Cochrane y lucha hasta el límite para abrirte paso hacia el norte.',
    objectives: [
      'Evitar el fuego cruzado de ambos blindados chilenos maniobrando a toda máquina.',
      'Concentrar las granadas ordinarias de 300 lb de la Torre Coles sobre el Almirante Cochrane (los Palliser antiblindaje peruanos nunca llegaron a tiempo).',
      'Sostener la torre de mando e intentar el espolonazo o la ruptura del cerco naval.',
    ],
    weaponSpecs: 'Torre Coles (2× Armstrong 300 lb) + piezas laterales + Espolón de proa',
    controls: [
      { key: 'W / S', action: 'Telégrafo de máquinas (Avante / Atrás)' },
      { key: 'A / D', action: 'Timón a Babor / Estribor' },
      { key: 'Ratón + Rueda', action: 'Girar Torre Coles y ajustar alcance' },
      { key: 'Clic Izquierdo', action: 'Fuego de Torre Coles (300 lb)' },
      { key: 'Q', action: 'Disparar piezas secundarias' },
      { key: 'R / M', action: 'Control de daños / Alternar minimapa' },
      { key: 'C', action: 'Alternar vista táctica / puente' },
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
      'Antes del alba, cubiertos por la densa camanchaca costera, los regimientos chilenos avanzan sobre las defensas fortificadas y minadas de Arica. Combate con tu fusil monotiro Comblain, dirige a tu escuadra por entre parapetos de sacos de arena y gaviones, evita los polvorines minados y corona la cima del Morro a la bayoneta.',
    objectives: [
      'Asaltar y capturar las fortificaciones exteriores: Fuerte Ciudadela y Fuerte del Este.',
      'Evitar los polvorines minados enterrados en las rutas de aproximación.',
      'Tomar la Batería del Morro en la cima del acantilado e izar el pabellón antes de agotar refuerzos.',
    ],
    weaponSpecs: 'Fusil belga Comblain M1871 (11 mm monotiro, bloque descendente, cartucho metálico fiable) + Bayoneta triangular',
    controls: [
      { key: 'W A S D', action: 'Desplazarse / Sprint [Shift] / Agacharse [C]' },
      { key: 'Clic Izq / Der', action: 'Disparar / Apuntar con alza metálica' },
      { key: 'R / F / H', action: 'Recargar (1 tiro) / Bayoneta / Vendaje' },
      { key: 'V / M', action: '1.ª ↔ 3.ª Persona / Alternar minimapa' },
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
    weaponSpecs: 'Fusil Chassepot de cartucho de papel (se traba tras muchos disparos; límpialo con R) y Peabody-Martini/Remington en Artesanos y Granaderos + Sable-bayoneta + Cañones Parrott',
    controls: [
      { key: 'W A S D', action: 'Desplazarse / Sprint [Shift] / Agacharse [C]' },
      { key: 'Clic Izq / Der', action: 'Disparar / Apuntar con alza metálica' },
      { key: 'R / F / H', action: 'Recargar (1 tiro) / Bayoneta / Vendaje' },
      { key: 'V / M', action: '1.ª ↔ 3.ª Persona / Alternar minimapa' },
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
  angamos_chile: {
    win: 'Los proyectiles perforantes de 250 libras del Almirante Cochrane destruyen la torre de mando y el aparato de gobierno del Huáscar, capturando al legendario monitor y asegurando el dominio absoluto del Pacífico para Chile.',
    lose: 'Pese al cerco combinado, los disparos certeros de 300 libras de Miguel Grau inutilizan la casamata y máquinas de los blindados chilenos, permitiendo al Huáscar escapar hacia el norte.',
  },
  angamos_peru: {
    win: 'Maniobrando con brillantez entre ambos blindados, el monitor Huáscar inutiliza al Cochrane y rompe la pinza naval frente a Punta Angamos, prolongando la campaña marítima peruana.',
    lose: 'Rodeado por el Cochrane y el Blanco Encalada, Miguel Grau muere en su torre de mando tras una resistencia épica. El Huáscar es capturado tras intentar sus últimos oficiales abrir las válvulas de fondo.',
  },
  arica_chile: {
    win: 'En unas dos horas y media de asalto entre la camanchaca y las explosiones de polvorines —55 minutos la fase final desde Morro Gordo—, los regimientos 3.° y 4.° de Línea toman Ciudadela, Fuerte del Este y coronan el Morro de Arica, izando el pabellón chileno sobre el Pacífico.',
    lose: 'Las minas y el fuego cruzado de las baterías peruanas desde los parapetos detienen la escalada por la pendiente oriental, obligando a la brigada chilena a replegarse hacia la pampa.',
  },
  arica_peru: {
    win: 'Cumpliendo el juramento de quemar el último cartucho, los defensores de Arica sostienen la línea con polvorines y cargas a la bayoneta, quebrando el impulso de los regimientos atacantes sobre la meseta del Morro.',
    lose: 'Superados tras una defensa heroica cuerpo a cuerpo en Ciudadela y el Fuerte del Este, caen Bolognesi y la guarnición en la cima del Morro ante el asalto final chileno de junio de 1880.',
  },
};
