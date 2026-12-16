-- Passadoria troca "Waves" (vapor) pelo ícone "Iron": um ferro de passar.
--
-- "Iron" não existe no lucide — é o glifo próprio declarado em
-- `EXTRA_ICONS` (components/layout/sidebar.tsx), que a sidebar consulta
-- quando o nome não é de lá.
--
-- Migration separada porque a `passadoria_producao` já foi publicada:
-- reescrevê-la quebraria o checksum de um banco que já a aplicou.

UPDATE "Subsector" SET icon = 'Iron' WHERE slug = 'passadoria';
