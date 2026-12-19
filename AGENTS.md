# Repository instructions

Follow the [GuicedEE Dark Factory standard](https://github.com/GuicedEE/DevelopmentSuite/blob/master/docs/DARK-FACTORY-AGENTIC-STANDARDS.md). Work on one authorised Ready issue in an isolated checkout of master. Check native blockers and the issue scope. Leave acceptance to an independent reviewer. Deliver tested scoped changes directly to master, verify the remote SHA and post evidence. On rejection mark Blocked. Never open a PR or force-push.

Use JDK 25+, Maven 4 wrapper and JPMS for modules. Read guicedee-webassembly and jwebmp-core before implementation. Keep generated bundles out of Git. Run the issue-specific build, browser and denial checks, record versions and skipped checks and update documentation. Do not introduce Angular, embed consumer-specific code, publish releases, deploy or use private credentials.
