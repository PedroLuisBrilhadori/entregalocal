import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsLatitude,
  IsLongitude,
  IsString,
  IsUUID,
} from 'class-validator';

export class PlanejarRotaDto {
  @IsUUID()
  empresaId!: string;

  @IsUUID()
  entregadorId!: string;

  @IsArray()
  @ArrayMaxSize(30)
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
