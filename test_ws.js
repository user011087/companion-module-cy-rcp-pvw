const WebSocket = require('ws')

function getDynstatus() {
        const deviceIp = '10.122.111.12';
        const dynstatusUrl = `ws://${deviceIp}/ws`

        //console.log('info', `Reading dynstatus from: ${dynstatusUrl}`)

        return new Promise((resolve, reject) => {
            const socket = new WebSocket(dynstatusUrl)
            let finished = false

            const finish = (error) => {
                if (finished) return

                finished = true
                clearTimeout(timeout)

                if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
                    socket.close()
                }

                if (error) {
                    reject(error)
                } else {
                    resolve()
                }
            }

            const timeout = setTimeout(() => {
                finish(new Error('Dynstatus request timed out'))
            }, 10000)

            socket.on('message', (data) => {
                try {
                    const status = JSON.parse(data.toString())
                    const elements = status.elements || []
                    //console.log('info', `Dynstatus elements: ${JSON.stringify(data.toString())}`)
                    console.log('info', `element: ${JSON.stringify(elements)}`)

                    const rcpElement = elements.find((element) => element.module === 'CyElement.Rcp')
                    console.log('info', `element: ${JSON.stringify(elements)}`)

                    const cameraElements = elements.filter(
                        (element) =>
                            element.module === 'CyElement.Camera' &&
                            element.build !== false &&
                            element.properties?.prefix &&
                            element.properties?.number !== undefined,
                    )

                    if (!rcpElement || cameraElements.length === 0) {
                        finish(new Error('No RCP or camera elements found in dynstatus'))
                        return
                    }

                    console.rcpType = rcpElement.properties.huid

                    console.rcpRoot = cameraElements[0].properties.prefix.split('/')[0]

                    console.cameras = new Map()

                    for (const element of cameraElements) {
                        const camera = {
                            technicalId: element.key,
                            number: element.properties.number,
                            prefix: element.properties.prefix,
                        }

                        console.cameras.set(camera.technicalId, camera)

                        console.log(
                            'info',
                            `Camera found: ${camera.technicalId} | ` + `number: ${camera.number} | ` + `prefix: ${camera.prefix}`,
                        )
                    }

                    console.previewTopic = `${console.rcpRoot}/${console.rcpType}` + '/rcp/status/volatile/preview'

                    console.log('info', `RCP root: ${console.rcpRoot}`)
                    console.log('info', `RCP type: ${console.rcpType}`)
                    console.log('info', `Preview topic: ${console.previewTopic}`)

                    finish()
                } catch (error) {
                    finish(error)
                }
            })

            socket.on('error', (error) => {
                finish(error)
            })
        })
    }

getDynstatus()
