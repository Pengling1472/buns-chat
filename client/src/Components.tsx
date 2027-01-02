import pinkBunny from "./assets/bunny-walkcycle-animations.png"

export class Bunny {
	id: string
	name: string
	x: number
	y: number
	width: number
	height: number
	targetX: number
	speed: number
	idle: number
	frame: number
	time: number
	timer: number
	type: number
	acceleration: number
	isRight: boolean
	isRunning: boolean
	image: HTMLImageElement
	constructor( id: string, name: string, bunnyType: number, canvas: HTMLCanvasElement ) {
		this.id = id
		this.name = name
		this.x = canvas.width / 2
		this.y = 930
		this.width = 20
		this.height = 20
		this.targetX = canvas.width / 2
		this.speed = 0.1
		this.timer = 125
		this.idle = 0
		this.frame = 0
		this.time = 0
		this.type = bunnyType
		this.acceleration = 0
		this.isRight = false
		this.isRunning = false
		this.image = new Image()
		
		this.image.src = pinkBunny
	}
	update( canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, deltaTime: number ) {
		if ( this.idle > 0 ) {
			if ( this.frame != 0 ) {
				this.time += deltaTime
				if ( this.time >= this.timer ) {
					this.frame = ( this.frame + 1 ) % 5
					this.time = 0
				}
			}
			
			this.idle = Math.max( this.idle - deltaTime, 0 )
			return this.draw( ctx )
		}
		
		this.time += deltaTime
		this.acceleration = Math.max( Math.min( this.acceleration + ( this.isRunning ? deltaTime : -deltaTime ) * 0.5, 1 ), 0 )
		this.speed = 0.1 + this.acceleration * 0.9
		
		if ( this.time >= this.timer ) {
			this.frame = ( this.frame + 1 ) % 5
			this.time = 0
		}
		
		const dx = this.targetX - this.x
		const distance = Math.abs( dx )
		const step = deltaTime * this.speed
		
		if ( distance <= step ) {
			this.randomTarget( canvas )
			this.idle = 400 + Math.random() * 800
			
			return this.draw( ctx )
		}
		
		this.isRight = ( dx / distance ) == 1
		
		this.x += dx / distance * step;
		this.draw( ctx )
	}
	draw( ctx: CanvasRenderingContext2D ) {
		ctx.save()
		if ( this.isRight ) {
			ctx.translate( this.x, this.y )
			ctx.scale( -1, 1 )
			ctx.translate( -this.x, -this.y )
		}
		ctx.drawImage(
			this.image,
			150 * this.frame, 150 * this.type, 150, 150,
			this.x - 150 / 2, this.y, 150, 150
		)
		ctx.restore()
		
		ctx.font = "bold 25px vcr-osd-mono"
		ctx.textAlign = "center"
		ctx.textBaseline = "bottom"
		
		ctx.fillStyle = "black"
		ctx.fillText( this.name, this.x, this.y + 12 )
	}
	randomTarget( canvas: HTMLCanvasElement ) {
		this.targetX = 150 / 2 + Math.floor( Math.random() * ( canvas.width - 150 ) )
		
		if ( Math.abs( this.targetX - this.x ) < 20 ) this.randomTarget( canvas )
	}
	happy() {
		this.isRunning = true
		this.timer = 32
		
		setTimeout( () => {
			this.isRunning = false
			this.timer = 125
		}, 10_000 )
	}
}