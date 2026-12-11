/**
 * Built-in sample study materials for instant testing.
 * Each is written like real lecture notes: headings, prose and definitions.
 */
export const SAMPLE_SETS = [
  {
    id: 'cs-os',
    subject: 'Computer Science',
    title: 'Operating Systems: Processes & Memory',
    blurb: 'Processes, threads, scheduling, deadlock and virtual memory.',
    text: `# Operating Systems: Processes and Memory

## Processes and Threads
An operating system (OS) is the software layer that manages hardware resources and provides common services to programs. A process is a program in execution, with its own address space, open files and CPU state. The operating system tracks each process using a Process Control Block (PCB), which stores the process ID, register values, scheduling priority and memory information.

A thread is the smallest unit of execution that the scheduler can run. Threads within the same process share memory and open files, which makes communication fast but requires careful synchronization. A context switch is the act of saving the state of one process or thread and loading the state of another; context switches add overhead because no useful work is done during them.

## CPU Scheduling
The scheduler decides which ready process runs next on the CPU. First-Come, First-Served (FCFS) runs processes in arrival order and can cause the convoy effect, where short jobs wait behind a long one. Round Robin gives each process a fixed time quantum and then preempts it, which improves response time for interactive systems. Shortest Job First minimizes average waiting time but requires knowing burst lengths in advance.

- Throughput: the number of processes completed per unit of time.
- Turnaround time: the total time from process submission to completion.
- Starvation: a situation where a process waits indefinitely because others are always chosen first.

## Synchronization and Deadlock
A race condition occurs when the outcome depends on the unpredictable timing of threads accessing shared data. A critical section is a code region that accesses shared resources and must not be executed by more than one thread at a time. A mutex is a lock that ensures mutual exclusion for a critical section.

Deadlock is a state in which a set of processes are each waiting for a resource held by another process in the set. Deadlock requires four conditions to hold at once: mutual exclusion, hold and wait, no preemption, and circular wait. Breaking any one of these conditions prevents deadlock.

## Memory Management
Virtual memory gives each process the illusion of a large, private address space that may exceed physical RAM. Paging divides virtual memory into fixed-size pages and physical memory into frames of the same size. The page table maps virtual page numbers to physical frame numbers. A Translation Lookaside Buffer (TLB) is a small, fast cache of recent page table entries that speeds up address translation.

A page fault happens when a program accesses a page that is not currently in physical memory, so the OS must load it from disk. Thrashing occurs when the system spends more time swapping pages than executing processes, usually because too many processes compete for too little memory.`,
  },
  {
    id: 'bio-cell',
    subject: 'Biology',
    title: 'Cell Biology & Cellular Respiration',
    blurb: 'Organelles, membranes, transport and how cells make ATP.',
    text: `# Cell Biology and Cellular Respiration

## Cell Structure
The cell is the basic structural and functional unit of all living organisms. Prokaryotic cells, such as bacteria, lack a nucleus and membrane-bound organelles. Eukaryotic cells, found in plants, animals and fungi, have a true nucleus and specialized organelles.

The nucleus is the organelle that stores the cell's DNA and controls gene expression. Ribosomes are molecular machines that synthesize proteins by translating messenger RNA. The endoplasmic reticulum is a network of membranes; rough ER is studded with ribosomes and processes proteins, while smooth ER synthesizes lipids and detoxifies chemicals. The Golgi apparatus modifies, sorts and packages proteins for secretion or delivery to other organelles.

Mitochondria are the organelles where cellular respiration produces most of the cell's ATP. Chloroplasts are organelles in plant cells that carry out photosynthesis. Lysosomes contain digestive enzymes that break down waste materials and worn-out cell parts.

## The Cell Membrane and Transport
The cell membrane is a selectively permeable phospholipid bilayer that controls what enters and leaves the cell. The fluid mosaic model describes the membrane as a flexible layer of lipids with embedded proteins that move laterally.

Diffusion is the movement of molecules from an area of higher concentration to an area of lower concentration. Osmosis is the diffusion of water across a selectively permeable membrane. Active transport moves substances against their concentration gradient and requires energy in the form of ATP. The sodium-potassium pump is a classic example of active transport, moving three sodium ions out and two potassium ions in per cycle.

## Cellular Respiration
Cellular respiration is the process by which cells break down glucose to release energy stored as ATP. Adenosine Triphosphate (ATP) is the main energy currency of the cell.

- Glycolysis: the first stage, which splits glucose into two pyruvate molecules in the cytoplasm and yields 2 ATP.
- Krebs cycle: a series of reactions in the mitochondrial matrix that produces NADH, FADH2 and carbon dioxide.
- Electron transport chain: a series of proteins in the inner mitochondrial membrane that uses NADH and FADH2 to pump protons and drive ATP synthase.

Oxygen is the final electron acceptor in the electron transport chain, which is why aerobic respiration requires oxygen. When oxygen is unavailable, cells rely on fermentation, which regenerates NAD+ but produces far less ATP. Aerobic respiration can yield about 30 to 32 ATP per glucose molecule.`,
  },
  {
    id: 'econ-micro',
    subject: 'Economics',
    title: 'Microeconomics: Supply, Demand & Markets',
    blurb: 'Market equilibrium, elasticity, market failures and costs.',
    text: `# Microeconomics: Supply, Demand and Markets

## Demand and Supply
Microeconomics is the study of how individuals and firms make decisions about allocating scarce resources. Scarcity means that limited resources cannot satisfy unlimited wants, so every choice involves a trade-off. Opportunity cost is the value of the next best alternative given up when making a choice.

The law of demand states that, all else equal, the quantity demanded of a good falls as its price rises. The law of supply states that the quantity supplied rises as price rises, because higher prices make production more profitable. A change in price causes a movement along the curve, while a change in income, tastes or input costs shifts the entire curve.

## Equilibrium
Market equilibrium is the point where quantity demanded equals quantity supplied. The equilibrium price is the price at which the market clears with no shortage or surplus. A shortage occurs when the price is below equilibrium and quantity demanded exceeds quantity supplied. A surplus occurs when the price is above equilibrium and quantity supplied exceeds quantity demanded.

A price ceiling is a legal maximum price; when set below equilibrium, it causes shortages, as with rent control. A price floor is a legal minimum price; when set above equilibrium, it causes surpluses, as with some minimum wage laws.

## Elasticity
Price elasticity of demand measures how responsive quantity demanded is to a change in price. Demand is elastic when the percentage change in quantity is larger than the percentage change in price. Demand is inelastic when quantity changes proportionally less than price, which is common for necessities such as insulin or gasoline. Goods with many close substitutes tend to have more elastic demand.

## Market Failure
Market failure occurs when free markets fail to allocate resources efficiently. An externality is a cost or benefit that affects a third party who did not choose to incur it. Pollution is a negative externality, while vaccination creates a positive externality. A public good is non-excludable and non-rival, such as national defense, which leads to the free-rider problem. A monopoly is a market with a single seller, which typically produces less and charges more than a competitive market.

## Costs of Production
Fixed costs do not change with the level of output, such as rent. Variable costs change with output, such as raw materials. Marginal cost is the additional cost of producing one more unit of output. Firms maximize profit by producing where marginal revenue equals marginal cost.`,
  },
];
