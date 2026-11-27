# GameForge AI — primeiro protótipo

Este ZIP contém uma primeira interface navegável, responsiva e em português, pensada para uso no celular.

## Como abrir
1. Extraia o ZIP.
2. Abra `index.html` em um navegador moderno.
3. No Android, use um gerenciador de arquivos e escolha Chrome ou outro navegador.

## O que já funciona nesta demonstração
- Painel inicial e navegação entre seções.
- Estúdio com seleção de engine e orientação vertical/horizontal/adaptável.
- Prévia visual demonstrativa com proporção retrato/paisagem.
- Assistente demonstrativo e classificador simples de intenção.
- Importação local de arquivos de áudio, modelos 3D e imagens.
- Histórico e salvamento local das configurações no navegador.

## O que ainda NÃO está conectado
- Nenhum modelo de IA ou API está integrado.
- Não gera modelos 3D.
- Não altera ou executa projetos reais.
- A biblioteca não sincroniza arquivos entre dispositivos/projetos; os arquivos selecionados ficam apenas na sessão.
- Não compila APK nem executa Godot/Three.js como jogo final.

## Próxima etapa técnica
Criar backend seguro com autenticação, banco de dados, armazenamento de assets, adaptadores de modelos de IA, sistema de jobs com estimativa/consentimento, versionamento/checkpoints e workers de build/teste. Chaves de API devem ficar em secrets do servidor, nunca no navegador.
