import { existsSync, readFileSync, writeFileSync } from "fs";
import { WebSocket, WebSocketServer } from 'ws';
import { createServer } from "http";
import express from "express";

import dotenv from "dotenv";
import { URLSearchParams } from 'url';

dotenv.config( { path: "../.env" } )

interface userMetadata {
	bunnyType: number,
	isOwner: boolean
}

let peopleChatted = new Map<string, userMetadata>( [] );

const app = express()
const server = createServer( app )
const wss = new WebSocketServer( { server: server } )

let client: WebSocket;
// let auth = new Oauth2();
// let chatId = ""

server.listen( 3000, () => console.log( "Server is running!" ) )

app.use( express.json() )
app.use( express.urlencoded( { extended: true } ) )

app.get( '/auth/twitch', ( _, res ) => {
	const params = new URLSearchParams( {
		response_type: "code",
		redirect_uri: `${process.env.TWITCH_URI}`,
		scope: "user:bot user:read:chat user:write:chat",
		client_id: `${process.env.TWITCH_CLIENT}`
	} )

	res.redirect( `https://id.twitch.tv/oauth2/authorize?${params}` )
} )

app.get( '/auth/twitch/callback', async ( req, res ) => {
	const { code, error, error_description } = req.query

	if ( error ) return res.status( 400 ).send( `Twitch auth error: ${error_description}` )

	try {
		const response = await fetch( "https://id.twitch.tv/oauth2/token", {
			method: "POST",
			headers: {
				"Content-Type": "application/x-www-form-urlencoded"
			},
			body: new URLSearchParams( {
				grant_type: "authorization_code",
				redirect_uri: `${process.env.TWITCH_URI}`,
				code: `${code}`,
				client_id: `${process.env.TWITCH_CLIENT}`,
				client_secret: `${process.env.TWITCH_SECRET}`
			} )
		} )

		const userData = await response.json()

		if ( !response.ok ) return res.status( response.status ).json( userData )

		res.status( 200 ).send( "✅ Token has successfully been saved" )

		writeFileSync( "data.json", JSON.stringify( userData, null, 4 ), "utf8" )
	} catch ( err ) {
		console.error( err )
		res.status( 500 ).send( "❌ Server error during Twitch OAuth" )
	}
} )

wss.on( "connection", ( ws ) => {
	console.log( "🔌 The client has successfully connected to the server" );

	client = ws;

	ws.on( "message", message => {
		console.log( message )
	} )

	ws.on( "close", () => {
		console.log( "🔌 The client has been disconnected" )
	} )
} );

/*
TWITCH API
*/

interface EventSubMessage {
	metadata: {
		message_id: string;
		message_type:
		| "session_welcome"
		| "session_keepalive"
		| "notification"
		| "session_reconnect"
		| "revocation";
		message_timestamp: string;
		subscription_type?: string;
	};
	payload: any;
}

const twitchWebSocketURL = 'wss://eventsub.wss.twitch.tv/ws'
let websocketSessionID = "";

( async () => {
	const auth = await getAuth()

	if ( !auth ) return
	
	startWebSocketClient()
} )()

async function getAuth () {
	try {
		const { access_token, refresh_token } = JSON.parse( readFileSync( "data.json", "utf8" ) )

		const response = await fetch( "https://id.twitch.tv/oauth2/validate", {
			method: "GET",
			headers: {
				"Authorization": "OAuth " + access_token
			}
		} )
	
		if ( response.status != 200 ) {
			console.log( "❌ Your twitch authorization is no longer valid, refreshing token..." )
		
			const response = await fetch( "https://id.twitch.tv/oauth2/token", {
				method: "POST",
				headers: {
					"Content-Type": "application/x-www-form-urlencoded"
				},
				body: new URLSearchParams( {
					client_id: `${process.env.TWITCH_CLIENT}`,
					client_secret: `${process.env.TWITCH_SECRET}`,
					grant_type: "refresh_token",
					refresh_token: `${refresh_token}`
				} )
			} )
	
			const data = await response.json()
	
			if ( !response.ok ) {
				throw new Error( `Refresh failed: ${data.message | response.status}` )
			}
	
			writeFileSync( "data.json", JSON.stringify( data, null, 4 ), "utf8" )
	
			console.log( "✅ Refresh has successfully been saved" )
			return true
		}
		console.log( "✅ Validation authorized" )
		return true
	} catch ( err ) {
		console.log( `Token not found: ${err}` )
		return false
	}
}

function startWebSocketClient() {
	const webSocketClient = new WebSocket( twitchWebSocketURL )

	webSocketClient.on( "error", console.error )

	webSocketClient.on( "close", () => {
		console.log( "🔌 WebSocket closed, you will no longer recieve chat messages" )
	} )

	webSocketClient.on( "message", ( event ) => {
		const data: EventSubMessage = JSON.parse( event.toString() )
		const { message_type, subscription_type } = data.metadata

		switch ( message_type ) {
			case "session_welcome": {
				websocketSessionID = data.payload.session.id
				registerEventSubListener()
			}
			case "notification": {
				if ( subscription_type == "channel.chat.message" && client ) {
					const chatEvent: {
						chatter_user_id: string,
						chatter_user_name: string,
						message_id: string,
						message: {
							text: string,
							fragments: {
								type: string,
								text: string,
								emote: {
									id: string,
									emote_set_id: string,
									owner_id: string
								}
							}[]
						},
						badges: {
							set_id: string,
							id: string,
							info: string
						}[]
					} = data.payload.event

					const id = chatEvent.chatter_user_id
					const messageId = chatEvent.message_id
					const author = chatEvent.chatter_user_name
					const content = chatEvent.message.fragments.map( fragment => {
						switch ( fragment.type ) {
							case "emote": {
								return `https://static-cdn.jtvnw.net/emoticons/v2/${fragment.emote.id}/default/dark/2.0`
							}
							case "text": {
								return fragment.text
							}
						}
					} )

					// const isMod = chatEvent.badges.some( item => item.set_id == "moderator" ) ?? false
					const isOwner = chatEvent.badges.some( item => item.set_id == "broadcaster" ) ?? false

					const command = content[ 0 ]?.split( " " ) ?? ""

					if ( command[ 0 ] == "!bunny" ) switch ( command[ 1 ] ) {
						case "sit":
							client.send( JSON.stringify( {
								id,
								type: "emote",
								emote: "sit"
							} ) )
							break
						case "loaf":
							client.send( JSON.stringify( {
								id,
								type: "emote",
								emote: "loaf"
							} ) )
							break
						case "chud":
							client.send( JSON.stringify( {
								id,
								type: "emote",
								emote: "chud"
							} ) )
							break
						case "happy":
							client.send( JSON.stringify( {
								id,
								type: "emote",
								emote: "happy"
							} ) )
							break
						case "sad":
							client.send( JSON.stringify( {
								id,
								type: "emote",
								emote: "sad"
							} ) )
							break
					}
					
					if ( !peopleChatted.has( id ) ) {
						peopleChatted.set( id, {
							bunnyType: Math.floor( Math.random() * 4 ),
							isOwner
						} )

						const metadata = peopleChatted.get( id )
	
						console.log( `🐇 ${author} has been added to the bunny collection!` )
	
						client.send( JSON.stringify( {
							type: "bunny",
							id,
							author,
							content,
							metadata
						} ) )
					}

					const metadata = peopleChatted.get( id )

					client.send( JSON.stringify( {
						type: "message",
						id: messageId,
						author,
						content,
						metadata
					} ) )
				}
			}
		}
	} )

	return webSocketClient
}

async function registerEventSubListener() {
	const { access_token } = JSON.parse( readFileSync( "data.json", "utf8" ) )

	const response = await fetch( "https://api.twitch.tv/helix/eventsub/subscriptions", {
		method: "POST",
		headers: {
			"Authorization": "Bearer " + access_token,
			"Client-Id": process.env.TWITCH_CLIENT ?? "",
			"Content-Type": "application/json"
		},
		body: JSON.stringify( {
			type: 'channel.chat.message',
			version: "1",
			condition: {
				broadcaster_user_id: process.env.TWITCH_ID,
				user_id: process.env.TWITCH_ID,
			},
			transport: {
				method: "websocket",
				session_id: websocketSessionID
			}
		} )
	} )

	if ( !response.ok ) {
		return console.log( "❌ Failed to listen your twitch chat" )
	}

	console.log( "✅ Listening to your twitch chat" )
}

// import { google } from "googleapis";
// import puppeteer, { Browser, Page } from "puppeteer"

// import dotenv from "dotenv";

// dotenv.config( { path: "../.env" } )

// const youtube = google.youtube( "v3" );
// const Oauth2 = google.auth.OAuth2;
// const scope = [
// 	'https://www.googleapis.com/auth/youtube.readonly',
// 	'https://www.googleapis.com/auth/youtube',
// 	'https://www.googleapis.com/auth/youtube.force-ssl'
// ];

// app.get( "/callback", async ( req, res ) => {
// 	const { code } = req.query
// 	const { tokens } = await auth.getToken( code as string )

// 	res.redirect( "/" )

// 	console.log( JSON.stringify( tokens, undefined, 4 ) )
// } )

// authorize()

// function authorize () {
// 	const { clientId, clientSecret, token } = JSON.parse( process.env.GOOGLE_CLIENT ?? "" )

// 	auth = new Oauth2( clientId, clientSecret, `http://localhost:3000/callback` )
// 	auth.setCredentials( token );
	
// 	checkForBroadcast()
// }

// async function checkForBroadcast () {
// 	console.log( "⌛ Checking for broadcast!" )
	
// 	try {
// 		const res = await youtube.liveBroadcasts.list( {
// 			auth,
// 			part: [ "snippet" ],
// 			broadcastStatus: "active"
// 		} )

// 		if ( !res.ok ) {
// 			console.log( "❎ No broadcast found, trying again in 3 seconds." )
	
// 			return setTimeout( () => {
// 				checkForBroadcast()
// 			}, 3_000 )
// 		}
	
// 		if ( res.data.items ) if ( res.data.items.length > 0 ) {
// 			if ( res.data.items[ 0 ].snippet ) {
// 				chatId = res.data.items[ 0 ].id ?? ""
	
// 				console.log( chatId )
	
// 				console.log( `✅ Broadcast has been found!\nTitle: ${res.data.items[ 0 ].snippet.title}` )
	
// 				connectBroadcastChat()
// 			}
// 		};
// 	} catch {
// 		const authUrl = auth.generateAuthUrl( {
// 			access_type: 'offline',
// 			scope
// 		} )
	
// 		console.log( "🔴 Invalid token!" )
		
// 		return console.log( authUrl )
// 	}
// }

// interface userMetadata {
// 	bunnyType: number,
// 	isOwner: boolean
// }

// let peopleChatted = new Map<string, userMetadata>( [] );

// async function connectBroadcastChat () {
// 	console.log( "⌛ Connecting to chat!" )

// 	const browser = await puppeteer.launch( {
// 		headless: true,
// 		args: [ '--no-sandbox' ]
// 	} )
// 	const page = await browser.newPage()

// 	page.on( "response", async ( response ) => {
// 		const url = response.url()

// 		if ( url.includes( "youtubei/v1/live_chat/get_live_chat" ) ) {
// 			try {
// 				const json: {
// 					continuationContents: {
// 						liveChatContinuation: {
// 							actions: []
// 						}
// 					}
// 					frameworkUpdates: {
// 						entityBatchUpdate: {
// 							mutations: []
// 						}
// 					}
// 					// markChatItemAsDeletedAction: {
// 					// 	deletedStateMessage: {
// 					// 		runs: {
// 					// 			text: string
// 					// 		}[]
// 					// 	},
// 					// 	targetItemId: string
// 					// }
// 				} = await response.json()
				
// 				const actions: {
// 					addChatItemAction: {
// 						item: {
// 							liveChatTextMessageRenderer: {
// 								id: string,
// 								authorExternalChannelId: string,
// 								authorName: {
// 									simpleText: string
// 								},
// 								authorPhoto: {
// 									thumbnails: []
// 								},
// 								message: {
// 									runs: {
// 										emoji: {
// 											image: {
// 												thumbnails: {
// 													url: string
// 												}[]
// 											}
// 										}
// 										text: string
// 									}[]
// 								},
// 								authorBadges: {
// 									liveChatAuthorBadgeRenderer: {
// 										tooltip: string
// 									}
// 								}[]
// 							}
// 						}
// 					}
// 				}[] = json.continuationContents.liveChatContinuation.actions

// 				if ( actions ) {
// 					actions.forEach( async action => {
// 						console.log( action )

// 						const messageRenderer = action.addChatItemAction.item.liveChatTextMessageRenderer

// 						if ( messageRenderer ) {
// 							const id = messageRenderer.id
// 							const channelId = messageRenderer.authorExternalChannelId
// 							const author = messageRenderer.authorName.simpleText
// 							const content = messageRenderer.message.runs.map( run => {
// 								if ( Object.hasOwn( run, "emoji" ) ) return run?.emoji?.image?.thumbnails.at( -1 )?.url

// 								return run.text
// 							} )

// 							// const isMod = messageRenderer.authorBadges.some( b => b.liveChatAuthorBadgeRenderer?.tooltip == "Moderator" )
// 							const isOwner = messageRenderer.authorBadges?.some( b => b.liveChatAuthorBadgeRenderer.tooltip == "Owner" ) ?? false

// 							const command = content[ 0 ]?.split( " " ) ?? ""

// 							if ( client ) {
// 								if ( command[ 0 ] == "!bunny" ) switch ( command[ 1 ] ) {
// 									case "sit":
// 										client.send( JSON.stringify( {
// 											type: "emote",
// 											author,
// 											emote: "sit"
// 										} ) )
// 										break
// 									case "loaf":
// 										client.send( JSON.stringify( {
// 											type: "emote",
// 											author,
// 											emote: "loaf"
// 										} ) )
// 										break
// 									case "chud":
// 										client.send( JSON.stringify( {
// 											type: "emote",
// 											author,
// 											emote: "chud"
// 										} ) )
// 										break
// 									case "happy":
// 										client.send( JSON.stringify( {
// 											type: "emote",
// 											author,
// 											emote: "happy"
// 										} ) )
// 										break
// 									case "sad":
// 										client.send( JSON.stringify( {
// 											type: "emote",
// 											author,
// 											emote: "sad"
// 										} ) )
// 										break
// 								}
// 								if ( !peopleChatted.has( author ) ) {
// 									peopleChatted.set( author, {
// 										bunnyType: Math.floor( Math.random() * 4 ),
// 										isOwner
// 									} )

// 									const metadata = peopleChatted.get( author )
									
// 									console.log( `${author} has been added to the bunny collection!` )
									
// 									client.send( JSON.stringify( {
// 										type: "bunny",
// 										id: channelId,
// 										author,
// 										content,
// 										metadata 
// 									} ) )
// 								}

// 								const metadata = peopleChatted.get( author )

// 								client.send( JSON.stringify( {
// 									type: "message",
// 									id,
// 									author,
// 									content,
// 									metadata
// 								} ) )
// 							}
// 						}
// 					} )
// 				}

// 				const mutations: {
// 						payload: {
// 							emojiFountainDataEntity: {
// 								reactionBuckets: {
// 									reactionsData: {
// 										unicodeEmojiId: number,
// 										reactionCount: number
// 									}[]
// 								}[]
// 							}
// 						}
// 				}[] = json.frameworkUpdates.entityBatchUpdate.mutations

// 				if ( mutations ) {
// 					mutations.forEach( mutation => {
// 						const fountainData = mutation?.payload?.emojiFountainDataEntity

// 						if ( fountainData?.reactionBuckets ) {
// 							fountainData.reactionBuckets.forEach( bucket => {
// 								console.log( `Reaction: ${bucket.reactionsData[ 0 ].unicodeEmojiId}\nCount: ${bucket.reactionsData[ 0 ].reactionCount}` )
// 							} )
// 						}
// 					} )
// 				}
// 			} catch ( err ) {
// 				console.log( err )
// 			}
// 		}
// 	} )

// 	try {
// 		await page.setUserAgent( 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36' )
// 		await page.goto( `https://youtube.com/live_chat?is_popout=1&v=${chatId}`, { waitUntil: 'networkidle2' } )

// 		console.log( `✅ You are connected to chat!` )
// 	} catch {
// 		return console.log( "🔴 There was an error connecting to chat!" )
// 	}
// }