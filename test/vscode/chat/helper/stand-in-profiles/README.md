Profiles of the stand-in claude program (`../claude-stand-in.js`), one module each: a channel sets
`CLAUDE_STAND_IN_PROFILE` to a module's name to have its `control(request, defaults)` answer control requests
before the stand-in's defaults do. A module returns the response, or `undefined` to leave a request to the defaults.
