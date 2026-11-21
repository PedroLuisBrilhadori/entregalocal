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

  /** entregadores do lote (K do sweep; 1..10) */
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

  /** origem = endereço da loja */
  @IsLatitude()
  origemLat!: number;

  @IsLongitude()
  origemLon!: number;
  /** 'otima' = Held-Karp exato (≤15 paradas); default 'heuristica' (NN+2-opt) */
  @IsIn(['heuristica', 'otima'])
  @IsOptional()
  estrategia?: 'heuristica' | 'otima';
}
