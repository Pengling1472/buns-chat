import { useState, useRef, useEffect } from 'react'
import { Bunny } from './Components'

import React from 'react'

import chungus from "./assets/pfp1.png"
import dinner from "./assets/pfp2.png"
import oreo from "./assets/pfp3.png"
import mcNugget from "./assets/pfp4.png"

interface userMetadata {
	bunnyType: number
	isOwner: boolean
}

export default function App() {
	const [ messages, setMessages ] = useState<{
		id: string
		profile: React.ReactNode
		author: string
		content: string[]
		isOwner: boolean
		isFading: boolean
	}[]>( [] )
	const canvasRef = useRef<HTMLCanvasElement>( null )
	const requestRef = useRef<number>( 0 )
	const deltaTime = useRef<number>( 0 )
	const lastTime = useRef<number>( 0 )
	
	const layers: Bunny[][] = [
		[]
	]
	
	function addBunny ( id: string, name: string, bunnyType: number ) {
		const canvas = canvasRef.current
		
		if ( !canvas ) return
		
		layers[ 0 ].push( new Bunny( id, name, bunnyType, canvas ) )
	}
	
	function addMessage ( id: string, isOwner: boolean, bunnyType: number, author: string, content: string[] ) {
		setMessages( messages => [ ...messages, {
			id,
			profile: ( <img className='profile' src={ bunnyType == 0 ? chungus : bunnyType == 1 ? dinner : bunnyType == 2 ? oreo : mcNugget }/> ),
			author,
			content,
			isOwner,
			isFading: false
		} ] )
		
		setTimeout( () => {
			setMessages( messages => messages.map( message => message.id == id ? {
				...message, isFading: true
			} : message ) )
			
			setTimeout( () => {
				setMessages( messages => messages.filter( message => message.id != id ) )
			}, 500 )
		}, 300_000 )
	}
	
	function tick ( timestamp: number ) {
		const canvas = canvasRef.current
		
		if ( !canvas ) return
		
		const ctx = canvas.getContext( "2d" ) as CanvasRenderingContext2D
		
		deltaTime.current = timestamp - lastTime.current
		lastTime.current = timestamp
		
		ctx.clearRect( 0, 0, canvas.width, canvas.height )
		
		for ( const layer of layers ) {
			for ( const object of layer ) {
				object.update( canvas, ctx, deltaTime.current )
			}
		}
		
		requestRef.current = requestAnimationFrame( tick )
	}
	
	useEffect( () => {
		if ( !canvasRef.current ) return
		
		const ctx = canvasRef.current.getContext( "2d" ) as CanvasRenderingContext2D
		
		canvasRef.current.width = 1920
		canvasRef.current.height = 1080
		
		document.fonts.ready.then( () => {
			ctx.font = "40px varela-round"
		} )
		
		requestRef.current = requestAnimationFrame( () => tick( lastTime.current ) )
		
		const ws = new WebSocket( "ws://localhost:3000" )
		
		ws.onmessage = event => {
			const { id, type, author, emote, content, metadata }: {
				id: string
				type: string,
				author: string,
				emote: string,
				content: string[]
				metadata: userMetadata
			} = JSON.parse( event.data )
			
			switch ( type ) {
				case "bunny": {
					addBunny( id, author, metadata.bunnyType )
					break
				}
				case "emote": {
					switch ( emote ) {
						case "happy":
						const bunny = layers[ 0 ].find( bunny => bunny.id == id )
						
						if ( bunny ) bunny.happy()
						break
					}
					break
				}
				case "message": {
					addMessage( id, metadata.isOwner, metadata.bunnyType, author, content )
					break
				}
			}
		}
		
		return () => {
			ws.close()
			if ( requestRef.current ) {
				cancelAnimationFrame( requestRef.current )
			}
		}
	}, [] )
	
	return ( <>
		<canvas ref={ canvasRef }/>
		<div className='chat-box'>
			<div className='messages'>
				{ messages.map( message =>
					<div key={ message.id } className={ `message ${ message.isFading ? 'message-fade-out' : '' }` }>
						{ message.profile }
						<span>
							<h1 className={ `author ${ message.isOwner ? 'owner' : '' }` }>{ `${message.author.slice( 0, 12 )}${message.author.length > 12 ? '...' : ''}` }</h1>
							<span className='triangle'/>
							<p className='content'>{
								message.content.length == 1 && message.content[ 0 ].startsWith( "https://" ) ?
								<img className='large-img' src={ message.content[ 0 ] }></img> :
								message.content.map( ( text, index ) => text.startsWith( "https://" ) ?
								<img key={ index } src={ text }/> : text )
							}</p>
						</span>
					</div> ) }
				</div>
			</div>
	</> ) }