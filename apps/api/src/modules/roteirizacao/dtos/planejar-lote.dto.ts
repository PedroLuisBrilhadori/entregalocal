import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsLatitude,
  IsLongitude,
  IsString,
  IsUUID,
} from 'class-validator';

export class PlanejarLoteDto {
  @IsUUID()
  empresaId!: string;

  /** batch delivery drivers (K from sweep; 1..10) */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  entregadorIds!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  pedidoIds!: string[];

  /** origin = store address */
  @IsLatitude()
  origemLat!: number;

  @IsLongitude()
  origemLon!: number;
  /** 'otima' = exact Held-Karp (≤15 stops); default 'heuristica' (NN+2-opt) */
  @IsIn(['heuristica', 'otima'])
  @IsOptional()
  estrategia?: 'heuristica' | 'otima';
}
